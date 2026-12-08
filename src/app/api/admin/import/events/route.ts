// src/app/api/admin/import/events/route.ts
// Ticket #201: the events of the business's main calendar for the import table, in the dates the person picked
// (?from=YYYY-MM-DD&to=YYYY-MM-DD on the business calendar; none: today and the next 30 days). Read only. Permission "appointments.import" (owner and staff); the business comes from the session. When the
// import is off for the business, the route answers as if it did not exist.
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import {
  appBusyBetween,
  calendarColors,
  importCalendarToken,
  importServices,
  linkedEventIdsFor,
  loadImportTenant,
} from "@/lib/appointment-import-data";
import { fetchEventPages } from "@/lib/google-event-pages";
import { resolveImportRange } from "@/lib/import-range";
import { defaultDialCodeForZone } from "@/lib/phone";
import { buildImportView } from "@/lib/import-view";
import { requirePermission } from "@/lib/permission-guard";
import { rateLimited } from "@/lib/rate-limit";

const READS_PER_MINUTE = 10;
const MINUTE_MS = 60_000;
/** The event's own notes are shown as a reference; a very long description is cut for the table. */
const NOTES_SHOWN = 1000;

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const access = await requirePermission("appointments.import");
    if (!access.ok) return access.response;
    const { tenantId, session } = access;

    const tenant = await loadImportTenant(tenantId);
    if (!tenant) return apiError("import_unavailable", 404);
    if (rateLimited(`import-events:${tenantId}:${session.user.id}`, READS_PER_MINUTE, MINUTE_MS)) {
      return apiError("too_many_attempts", 429);
    }

    const now = new Date();
    const params = new URL(req.url).searchParams;
    const range = resolveImportRange({ from: params.get("from"), to: params.get("to"), now, zone: tenant.timeZone });
    if (!range.ok) return apiError(range.error, 400);

    const token = await importCalendarToken(tenantId);
    if (!token) return apiError("calendar_read_failed", 503);

    const from = new Date(range.timeMin);
    const to = new Date(range.timeMax);
    const [read, colors, services, appBusy] = await Promise.all([
      fetchEventPages({ fetch, accessToken: token, calendarId: "primary", timeMin: range.timeMin, timeMax: range.timeMax }),
      calendarColors(fetch, token),
      importServices(tenantId),
      appBusyBetween(tenantId, from, to),
    ]);
    if (read.failure) {
      console.error("[import/events] calendar read refused", read.failure.status);
      return apiError("calendar_read_failed", 503);
    }

    const linkedEventIds = await linkedEventIdsFor(tenantId, read.items.map((e) => e?.id));
    const view = buildImportView({
      events: read.items,
      linkedEventIds,
      appBusy,
      now,
      defaultDial: defaultDialCodeForZone(tenant.timeZone),
    });

    return NextResponse.json(
      {
        window: { fromDay: range.fromDay, toDay: range.toDay },
        timeZone: tenant.timeZone,
        truncated: read.truncated,
        rows: view.rows.map((row) => ({ ...row, notes: row.notes.slice(0, NOTES_SHOWN) })),
        series: view.series,
        colors: view.colors.map((c) => ({ ...c, hex: c.colorId ? colors.event[c.colorId] ?? null : colors.calendar })),
        services,
        // The table warns about minors and asks the companion (#177); importing is never blocked by it.
        minorsPolicy: tenant.minorsPolicy,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[GET /api/admin/import/events] Error:", error instanceof Error ? error.name : "error");
    return apiError("internal_error", 500);
  }
}
