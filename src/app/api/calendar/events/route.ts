// src/app/api/calendar/events/route.ts
// Unified events endpoint returning both native CRM appointments and external Google/Microsoft events
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { can, omitClinicalNotes } from "@/lib/permissions";
import { getAppToken, getConnectedProvider } from "@/lib/connected-apps";
import { linkedEventKeys, linkKey } from "@/lib/calendar-sync";
import { listGoogleCalendarEvents } from "@/lib/google-event-pages";
import { hiddenImportEvents, linkedImportEvents } from "@/lib/calendar-import-rule";
import { importLinksFor } from "@/lib/calendar-import-data";
import { cancelSettingFor } from "@/lib/calendar-cancel-data";
import { agendaCancelMarks, isPrimaryCalendar } from "@/lib/calendar-cancel-rule";
import { DEFAULT_SERVICE_DURATION } from "@/lib/duration-units";

export const dynamic = "force-dynamic";

const CANCELLED_EVENT_COLOR = "#ef4444";

export async function GET(req: NextRequest) {
  const access = await requirePermission("appointments.view");
  if (!access.ok) return access.response;
  const { tenantId, role } = access;
  // Clinical notes only reach roles with "appointments.notes" (field and description text).
  const canNotes = can(role, "appointments.notes");

  const { searchParams } = new URL(req.url);
  const rawStart = new Date(searchParams.get("start") ?? Date.now() - 7 * 86400000);
  const rawEnd = new Date(searchParams.get("end") ?? Date.now() + 30 * 86400000);
  const timeMin = new Date(rawStart.getTime() - 86400000).toISOString();
  const timeMax = new Date(rawEnd.getTime() + 86400000).toISOString();

  // 1. Cargar citas nativas del CRM (creadas vía web, WhatsApp o recepcionista)
  let nativeEvents: any[] = [];
  let linked = new Set<string>();
  try {
    // Where in person visits happen: the business address, when it has one.
    const place = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { hasPhysicalLocation: true, address: true },
    });
    const officeAddress = place?.hasPhysicalLocation ? place.address : null;

    const nativeAppts = await prisma.appointment.findMany({
      where: {
        tenantId,
        deletedAt: null,
        appointmentDate: {
          gte: new Date(rawStart.getTime() - 86400000),
          lte: new Date(rawEnd.getTime() + 86400000),
        },
      },
      include: {
        product: { select: { name: true, durationMinutes: true, price: true, priceMode: true } },
        user: { select: { name: true, email: true } },
      },
      orderBy: { appointmentDate: "asc" },
    });

    linked = linkedEventKeys(nativeAppts);

    nativeEvents = nativeAppts.map((a) => {
      const start = a.appointmentDate;
      const end = new Date(start.getTime() + (a.durationMinutes || DEFAULT_SERVICE_DURATION) * 60000);
      const patientName = a.customerName || a.user?.name || "Paciente";
      const serviceName = a.product?.name || "Consulta Médica";

      let status: "attended" | "pending" | "cancelled" = "pending";
      let color = "#f59e0b"; // amber for pending

      if (a.status === "CONFIRMED") {
        status = "attended";
        color = "#16a34a"; // emerald
      } else if (a.status === "COMPLETED") {
        status = "attended";
        color = "#2563eb"; // blue
      } else if (a.status === "CANCELLED" || a.status === "NO_SHOW") {
        status = "cancelled";
        color = "#ef4444"; // red
      }

      return {
        id: `native_${a.id}`,
        title: `${patientName} — ${serviceName}`,
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: false,
        backgroundColor: color,
        borderColor: color,
        extendedProps: omitClinicalNotes(role, {
          status,
          appointmentStatus: a.status,
          source: "native",
          description: `Servicio: ${serviceName}\nPaciente: ${patientName}${a.customerPhone ? `\nTel: ${a.customerPhone}` : ""}${a.customerBirthYear != null ? `\nAño de nacimiento: ${a.customerBirthYear}` : a.customerAge != null ? `\nEdad: ${a.customerAge} años` : ""}${a.modality ? `\nModalidad: ${a.modality === "ONLINE" ? "En línea" : "Presencial"}` : ""}${a.notes ? `\nMotivo: ${a.notes}` : ""}${canNotes && a.internalNotes ? `\nNotas Clínicas: ${a.internalNotes}` : ""}`,
          // Older visits (no modality) keep the previous generic label.
          location:
            a.modality === "ONLINE"
              ? a.meetUrl ? `En línea - ${a.meetUrl}` : "En línea"
              : a.modality === "IN_PERSON"
                ? officeAddress || "Presencial"
                : "Consultorio / Presencial",
          modality: a.modality,
          patientName,
          patientPhone: a.customerPhone,
          patientEmail: a.customerEmail || a.user?.email,
          service: serviceName,
          notes: a.notes,
          internalNotes: a.internalNotes,
          appointmentId: a.id,
        }),
      };
    });
  } catch (err) {
    console.error("[calendar/events] Error fetching native appointments:", err);
  }

  // 2. Cargar eventos de Google Calendar o Microsoft si están conectados
  let externalEvents: any[] = [];
  const provider = await getConnectedProvider(tenantId, ["GOOGLE", "MICROSOFT"]);

  if (provider) {
    try {
      const accessToken = await getAppToken(tenantId, provider);
      if (accessToken) {
        if (provider === "GOOGLE") {
          // Events that mirror a native booking are already shown as native events. An imported visit's event is
          // hidden only while it is the visit's exact double; otherwise it shows and holds its hour (#189).
          const google = await getGoogleEvents(accessToken, timeMin, timeMax);
          const raw = google.map((e) => e._event);
          const links = await importLinksFor(tenantId, "GOOGLE", google.map((e) => e.id)).catch((err: unknown) => {
            console.warn("[calendar/events] Could not read imported links; showing every event:", err);
            return [];
          });
          const hidden = hiddenImportEvents("GOOGLE", raw, links);
          const linkedShown = linkedImportEvents("GOOGLE", raw, links);
          // P12: a cancelled imported visit's event hides behind the visit; an unlinked event in the cancel color
          // reads as cancelled in the calendar.
          const marks = agendaCancelMarks(
            await cancelSettingFor(tenantId),
            raw.map((event: any) => ({ id: event.id, colorId: event.colorId ?? null, onPrimary: event.onPrimary === true })),
            links.filter((link) => link.deletedAt === null),
          );
          externalEvents = google
            .filter((e) => {
              const key = linkKey("GOOGLE", e.id);
              if (marks.freedByState.has(e.id)) return false;
              return !hidden.has(key) && (linkedShown.has(key) || !linked.has(key));
            })
            .map(({ _event, ...e }) => (marks.paintedCancelled.has(e.id) ? asCancelledInCalendar(e) : e));
        } else {
          externalEvents = (await getMicrosoftEvents(accessToken, timeMin, timeMax)).filter(
            (e) => !linked.has(linkKey("MICROSOFT", e.id))
          );
        }
      }
    } catch (err) {
      console.warn("[calendar/events] Could not load external calendar events:", err);
    }
  }

  const allEvents = [...nativeEvents, ...externalEvents];
  const statuses = allEvents.map((e) => e.extendedProps?.status ?? "pending");

  return NextResponse.json({
    events: allEvents,
    hasExternalCalendar: !!provider,
    provider: provider ?? null,
    stats: {
      total: statuses.length,
      attended: statuses.filter((s) => s === "attended").length,
      cancelled: statuses.filter((s) => s === "cancelled").length,
      pending: statuses.filter((s) => s === "pending").length,
    },
  });
}

// ── Google Calendar Helper ──────────────────────────────────────────
/** A Google event in the business's cancel color: shown as cancelled in the calendar, like one Google cancelled. */
function asCancelledInCalendar<T extends { extendedProps: Record<string, unknown> }>(event: T): T {
  return {
    ...event,
    backgroundColor: CANCELLED_EVENT_COLOR,
    borderColor: CANCELLED_EVENT_COLOR,
    extendedProps: { ...event.extendedProps, status: "cancelled" },
  };
}

async function getGoogleEvents(accessToken: string, timeMin: string, timeMax: string): Promise<any[]> {
  // Every page of every calendar (ticket #198): one page of 100 hid the end of a busy month.
  const { items: allItems, primaryCalEmail, truncated } = await listGoogleCalendarEvents({
    fetch,
    accessToken,
    timeMin,
    timeMax,
  });
  if (truncated) {
    console.warn("[calendar/events] Page cap reached: later Google events are not shown.");
  }

  const now = new Date();

  return allItems.map((item: any) => {
    const isAllDay = !!item.start?.date;
    const startStr = isAllDay ? item.start.date : item.start.dateTime;
    const startDate = new Date(startStr);
    const googleCancelled = item.status === "cancelled";

    let status: "attended" | "pending" | "cancelled";
    let color: string;
    if (googleCancelled) {
      status = "cancelled"; color = CANCELLED_EVENT_COLOR;
    } else if (startDate < now) {
      status = "attended"; color = "#16a34a";
    } else {
      status = "pending"; color = "#6366f1"; // Indigo for Google Calendar events
    }

    return {
      id: item.id,
      // The raw fields the import rule reads (#189); removed before the response.
      _event: {
        id: item.id,
        status: item.status,
        updated: item.updated,
        start: item.start,
        end: item.end,
        colorId: item.colorId ?? null,
        onPrimary: isPrimaryCalendar(item._calendarId, primaryCalEmail),
      },
      title: `[Google] ${item.summary ?? "(sin título)"}`,
      start: startStr,
      end: isAllDay ? item.end?.date : item.end?.dateTime,
      allDay: isAllDay,
      backgroundColor: color,
      borderColor: color,
      extendedProps: {
        status,
        source: "google",
        description: item.description ?? "",
        location: item.location ?? "",
        htmlLink: item.htmlLink ?? "",
        eventId: item.id,
        calendarId: item._calendarId,
        calendarOwnerEmail: primaryCalEmail,
      },
    };
  });
}

// ── Microsoft Calendar Helper ───────────────────────────────────────
async function getMicrosoftEvents(accessToken: string, timeMin: string, timeMax: string): Promise<any[]> {
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/calendarView?` +
    new URLSearchParams({
      startDateTime: timeMin,
      endDateTime: timeMax,
      $top: "200",
      $orderby: "start/dateTime",
    }).toString(),
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!res.ok) return [];

  const data = await res.json();
  const items: any[] = data.value ?? [];
  const now = new Date();

  return items.map((item: any) => {
    const isAllDay = item.isAllDay ?? false;
    const startStr = item.start?.dateTime
      ? new Date(item.start.dateTime + "Z").toISOString()
      : item.start?.dateTime;
    const endStr = item.end?.dateTime
      ? new Date(item.end.dateTime + "Z").toISOString()
      : item.end?.dateTime;
    const startDate = new Date(startStr);
    const msCancelled = item.isCancelled === true;

    let status: "attended" | "pending" | "cancelled";
    let color: string;
    if (msCancelled) {
      status = "cancelled"; color = "#ef4444";
    } else if (startDate < now) {
      status = "attended"; color = "#16a34a";
    } else {
      status = "pending"; color = "#0284c7"; // Sky blue for Outlook
    }

    return {
      id: item.id,
      title: `[Outlook] ${item.subject ?? "(sin título)"}`,
      start: startStr,
      end: endStr,
      allDay: isAllDay,
      backgroundColor: color,
      borderColor: color,
      extendedProps: {
        status,
        source: "microsoft",
        description: item.bodyPreview ?? "",
        location: item.location?.displayName ?? "",
        htmlLink: item.webLink ?? "",
        eventId: item.id,
      },
    };
  });
}
