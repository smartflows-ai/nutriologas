// src/lib/google-calendar.ts
// Shared utilities for Google Calendar and Gmail operations (per-tenant).
// Used by internal API endpoints that n8n calls.

import { clinicDateTime } from "./clinic-time";
import { colorPatchBody, type ColorPatch } from "@/lib/visit-own-color";
import { fetchEventPages } from "./google-event-pages";

// Wall-clock times here are the business's own (Tenant.timeZone, ticket #111): every function receives the zone.

const TIME_RANGES: Record<string, { start: string; end: string }> = {
  morning: { start: "08:00", end: "12:00" },
  afternoon: { start: "12:00", end: "17:00" },
  evening: { start: "17:00", end: "20:00" },
  any: { start: "08:00", end: "20:00" },
};

// ── Google Calendar API ─────────────────────────────────────────

/**
 * Fetch events from the primary calendar within a time range, across every result page (ticket #198).
 * Any refused page is an error, as before: callers never get a partial list presented as complete.
 */
export async function fetchCalendarEvents(
  accessToken: string,
  timeMin: string,
  timeMax: string
): Promise<any[]> {
  const result = await fetchEventPages({ fetch, accessToken, calendarId: "primary", timeMin, timeMax });

  if (result.failure) {
    console.error("[google-calendar] Error fetching events:", result.failure.body);
    throw new Error(`Google Calendar API error: ${result.failure.status}`);
  }
  if (result.truncated) {
    console.warn("[google-calendar] Page cap reached: later events in the range are not counted.");
  }
  return result.items;
}

/**
 * Check for conflicting events in a time range.
 * Returns only real conflicts (opaque, overlapping events).
 */
export async function checkCalendarConflicts(
  accessToken: string,
  startDateTime: string,
  endDateTime: string
): Promise<{ hasConflicts: boolean; conflicts: any[] }> {
  const events = await fetchCalendarEvents(accessToken, startDateTime, endDateTime);

  const userStart = new Date(startDateTime).getTime();
  const userEnd = new Date(endDateTime).getTime();

  const conflicts = events.filter((e: any) => {
    if (!e.start || e.transparency === "transparent") return false;
    if (e.status === "cancelled") return false;

    const eStart = new Date(e.start.dateTime || e.start.date).getTime();
    const eEnd = new Date(e.end.dateTime || e.end.date).getTime();

    // Overlap with 1s tolerance to avoid edge-touching false positives
    return userStart < eEnd - 1000 && userEnd > eStart + 1000;
  });

  return { hasConflicts: conflicts.length > 0, conflicts };
}

/**
 * Create a Google Calendar event. It gets a Google Meet link unless withMeet is false (in person visits).
 * Without an attendee email no invitation is sent: the event only lands on the doctor's calendar.
 */
export async function createCalendarEvent(
  accessToken: string,
  event: {
    summary: string;
    description: string;
    startDateTime: string;
    endDateTime: string;
    attendeeEmail: string;
    withMeet?: boolean;
    location?: string;
    /** The business zone (IANA), so the event shows in the business's hours. */
    timeZone: string;
    /** The visits' color chosen by the admin (plan §C), or an own color carried over; none: the calendar's own color. */
    colorId?: string | null;
    /** Our hidden marks for that color (plan color-de-cita): who put it. */
    privateMarks?: Readonly<Record<string, string>>;
  }
): Promise<any> {
  const withMeet = event.withMeet !== false;
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?" +
      new URLSearchParams({
        conferenceDataVersion: "1",
        sendUpdates: "all",
      }).toString(),
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: event.summary,
        description: event.description,
        location: event.location || undefined,
        start: { dateTime: event.startDateTime, timeZone: event.timeZone },
        end: { dateTime: event.endDateTime, timeZone: event.timeZone },
        attendees: event.attendeeEmail ? [{ email: event.attendeeEmail }] : undefined,
        ...(event.colorId ? { colorId: event.colorId } : {}),
        ...(event.privateMarks && Object.keys(event.privateMarks).length > 0
          ? { extendedProperties: { private: event.privateMarks } }
          : {}),
        conferenceData: withMeet
          ? {
              createRequest: {
                requestId: `meet-${Date.now()}`,
                conferenceSolutionKey: { type: "hangoutsMeet" },
              },
            }
          : undefined,
        reminders: { useDefault: true },
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    console.error("[google-calendar] Error creating event:", text);
    throw new Error(`Failed to create event: ${res.status}`);
  }

  return res.json();
}

/**
 * Update the time range of an existing event (reschedule).
 */
export async function updateCalendarEvent(
  accessToken: string,
  eventId: string,
  range: { startDateTime: string; endDateTime: string; timeZone: string },
  // New title and description when the visit's details change (ticket #103); omitted, they are kept.
  text?: { summary: string; description: string }
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        start: { dateTime: range.startDateTime, timeZone: range.timeZone },
        end: { dateTime: range.endDateTime, timeZone: range.timeZone },
        ...(text ? { summary: text.summary, description: text.description } : {}),
      }),
    }
  );

  if (!res.ok) {
    const text = await res.text();
    console.error("[google-calendar] Error updating event:", text);
    throw new Error(`Failed to update event: ${res.status}`);
  }
}

/**
 * Delete an event (cancellation). A 404 or 410 means it is already gone. `sendUpdates` is "all" for an event the app
 * created (the patient is told, as always) and "none" for an imported one, whose guests belong to the business (P12).
 */
export async function deleteCalendarEvent(accessToken: string, eventId: string, sendUpdates: "all" | "none" = "all"): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=${sendUpdates}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const text = await res.text();
    console.error("[google-calendar] Error deleting event:", text);
    throw new Error(`Failed to delete event: ${res.status}`);
  }
}

// ── Availability Logic ──────────────────────────────────────────

/**
 * Find available time slots for a given date and duration.
 */
export async function findAvailableSlots(
  accessToken: string,
  date: string,
  duration: number,
  timePreference: string,
  zone: string
): Promise<{
  success: boolean;
  availableSlots: string[];
  formattedResponse: string;
  message: string;
}> {
  const range = TIME_RANGES[timePreference] || TIME_RANGES.any;
  const timeMin = clinicDateTime(date, range.start, zone);
  const timeMax = clinicDateTime(date, range.end, zone);

  const events = await fetchCalendarEvents(accessToken, timeMin, timeMax);

  // Extract busy periods
  const busyPeriods = events
    .filter((e: any) => e.start && e.transparency !== "transparent" && e.status !== "cancelled")
    .map((e: any) => ({
      start: new Date(e.start.dateTime || e.start.date).getTime(),
      end: new Date(e.end.dateTime || e.end.date).getTime(),
    }));

  // Generate candidate slots
  const [startHour, startMin] = range.start.split(":").map(Number);
  const [endHour, endMin] = range.end.split(":").map(Number);
  const startMinutes = startHour * 60 + startMin;
  const endMinutes = endHour * 60 + endMin;

  const availableSlots: string[] = [];
  for (let current = startMinutes; current + duration <= endMinutes; current += duration) {
    const h = Math.floor(current / 60);
    const m = current % 60;
    const timeStr = `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;

    // Check if this slot overlaps any busy period
    const slotStart = new Date(clinicDateTime(date, timeStr, zone)).getTime();
    const slotEnd = slotStart + duration * 60000;

    const hasConflict = busyPeriods.some(
      (bp) => slotStart < bp.end && slotEnd > bp.start
    );

    if (!hasConflict) {
      availableSlots.push(timeStr);
    }
  }

  const formattedSlots =
    availableSlots.length > 0
      ? availableSlots.map((slot, idx) => `${idx + 1}. ${slot}`).join("\n")
      : "No hay horarios disponibles en este rango.";

  return {
    success: true,
    availableSlots,
    formattedResponse: `Horarios disponibles para ${date}:\n${formattedSlots}`,
    message:
      availableSlots.length > 0
        ? `Encontré ${availableSlots.length} horarios disponibles para una reunión de ${duration} minutos`
        : `Lo siento, no tengo espacios libres el ${date} en ese horario.`,
  };
}

// ── Event Data Preparation ──────────────────────────────────────

/**
 * Prepare event data from raw input (date, time, duration, attendee info).
 */
export function prepareEventData(input: {
  date: string;
  time: string;
  duration: number;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone?: string;
  meetingTopic?: string;
  tenantName?: string;
  zone: string;
}) {
  const { date, time, duration, attendeeName, attendeeEmail, attendeePhone, meetingTopic, tenantName, zone } = input;

  const startDateTime = clinicDateTime(date, time, zone);
  const endDateTime = new Date(new Date(startDateTime).getTime() + duration * 60000).toISOString();

  const topic = meetingTopic || "Consulta";
  const client = attendeeName || "Cliente";
  const phone = attendeePhone || "No registrado";
  const business = tenantName || "Negocio";

  const summary = `Consulta ${business}: ${topic} - ${client}`;

  // Plain text: Google Calendar shows the description as is, so no HTML tags here.
  const description = [
    `Sesión de Consulta - ${business}`,
    `Tema: ${topic}`,
    `Cliente: ${client}`,
    `Email: ${attendeeEmail}`,
    `Teléfono: ${phone}`,
    "",
    "Esta sesión ha sido agendada automáticamente por el Asistente Virtual.",
    "Se ha generado un enlace de Google Meet para esta reunión.",
  ].join("\n");

  return {
    summary,
    description,
    startDateTime,
    endDateTime,
    timeZone: zone,
    attendeeName: client,
    attendeeEmail,
    date,
    time,
    duration,
    topic,
  };
}

// ── Gmail API ───────────────────────────────────────────────────

/**
 * Send an email via Gmail API using the tenant's OAuth token.
 */
export async function sendGmailMessage(
  accessToken: string,
  to: string,
  subject: string,
  htmlBody: string
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  // Build RFC 2822 message
  const messageParts = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
    "MIME-Version: 1.0",
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(htmlBody).toString("base64"),
  ];

  const rawMessage = Buffer.from(messageParts.join("\r\n"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw: rawMessage }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("[gmail] Error sending email:", text);
    return { success: false, error: `Gmail API error: ${res.status}` };
  }

  const data = await res.json();
  return { success: true, messageId: data.id };
}

/**
 * Build the HTML confirmation email for a calendar event.
 */
export function buildConfirmationEmail(eventData: {
  attendeeName: string;
  attendeeEmail: string;
  date: string;
  time: string;
  duration: number;
  topic: string;
  meetLink: string;
  tenantName: string;
}): string {
  const { attendeeName, date, time, duration, topic, meetLink, tenantName } = eventData;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background-color:#f4f7fa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f4f7fa;">
    <tr>
      <td align="center" style="padding:40px 15px;">
        <table border="0" cellpadding="0" cellspacing="0" width="600" style="background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,0.1);">
          <!-- Header -->
          <tr>
            <td align="center" style="background:linear-gradient(135deg,#0e3862 0%,#0c5297 50%,#0d4277 100%);padding:50px 30px;">
              <h1 style="margin:0;font-size:28px;color:#ffffff;font-weight:600;">¡Consulta Confirmada!</h1>
              <p style="margin:10px 0 0;font-size:16px;color:rgba(255,255,255,0.9);">Tu videollamada está agendada</p>
            </td>
          </tr>
          <!-- Content -->
          <tr>
            <td style="padding:40px 30px;color:#333333;">
              <p style="font-size:16px;line-height:1.6;margin:0 0 25px;color:#555555;">
                Hola <strong>${attendeeName}</strong>,
              </p>
              <p style="font-size:16px;line-height:1.6;margin:0 0 30px;color:#555555;">
                Gracias por agendar tu consulta con <strong>${tenantName}</strong>. Aquí están los detalles:
              </p>
              <!-- Details Card -->
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#f8f9fb;border-radius:8px;padding:25px;margin-bottom:30px;">
                <tr><td>
                  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:15px;">
                    <tr>
                      <td width="30" valign="top"><span style="font-size:20px;">📅</span></td>
                      <td>
                        <p style="margin:0;font-size:14px;color:#666666;font-weight:500;">Fecha y Hora</p>
                        <p style="margin:5px 0 0;font-size:16px;color:#0c5297;font-weight:600;">${date} - ${time}</p>
                      </td>
                    </tr>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:15px;">
                    <tr>
                      <td width="30" valign="top"><span style="font-size:20px;">⏱️</span></td>
                      <td>
                        <p style="margin:0;font-size:14px;color:#666666;font-weight:500;">Duración</p>
                        <p style="margin:5px 0 0;font-size:16px;color:#333333;font-weight:600;">${duration} minutos</p>
                      </td>
                    </tr>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" width="100%">
                    <tr>
                      <td width="30" valign="top"><span style="font-size:20px;">💡</span></td>
                      <td>
                        <p style="margin:0;font-size:14px;color:#666666;font-weight:500;">Tema</p>
                        <p style="margin:5px 0 0;font-size:16px;color:#333333;">${topic}</p>
                      </td>
                    </tr>
                  </table>
                </td></tr>
              </table>
              <!-- CTA Button -->
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom:30px;">
                <tr>
                  <td align="center">
                    <a href="${meetLink}" style="display:inline-block;padding:16px 40px;background:linear-gradient(135deg,#0c5297,#0e3862);color:#ffffff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:600;">
                      🎥 Ir a Videollamada
                    </a>
                  </td>
                </tr>
              </table>
              <p style="font-size:15px;line-height:1.6;margin:0;color:#666666;">
                Si necesitas reprogramar o tienes alguna pregunta, contáctanos.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td align="center" style="padding:30px;background-color:#fafbfc;">
              <p style="margin:0 0 10px;font-size:16px;color:#0c5297;font-weight:600;">${tenantName}</p>
              <p style="margin:0;font-size:12px;color:#999999;">Este correo fue enviado porque agendaste una consulta.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const eventUrl = (eventId: string) => `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`;

/**
 * Writes a color and our marks (visit-own-color.ts): the color we wrote is remembered on the event itself, so a color
 * the business set by hand is never taken for ours. No attendee is notified.
 */
export async function setCalendarEventColor(accessToken: string, eventId: string, patch: ColorPatch): Promise<void> {
  const res = await fetch(`${eventUrl(eventId)}?sendUpdates=none`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(colorPatchBody(patch)),
  });
  if (!res.ok) throw new Error(`Failed to color event: ${res.status}${await googleReasonOf(res)}`);
}

/** Google's reason for a refusal, for the server log only: its message and first reason, cut to 200 characters. */
async function googleReasonOf(res: Response): Promise<string> {
  try {
    const body = await res.json();
    const message = typeof body?.error?.message === "string" ? body.error.message : "";
    const reason = typeof body?.error?.errors?.[0]?.reason === "string" ? body.error.errors[0].reason : "";
    const text = [reason, message].filter(Boolean).join(": ").slice(0, 200);
    return text ? ` (${text})` : "";
  } catch {
    return "";
  }
}

/** The event as Google holds it, or null when it is gone (404 or 410). Any other failure throws. */
export async function getCalendarEvent(accessToken: string, eventId: string): Promise<any | null> {
  const res = await fetch(eventUrl(eventId), { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(`Failed to read event: ${res.status}`);
  return res.json();
}

/** Writes a cancel paint or its undo (calendar-cancel-paint.ts). Only a change of guests tells anyone. */
export async function patchCalendarEvent(
  accessToken: string,
  eventId: string,
  patch: object,
  sendUpdates: "all" | "none",
): Promise<void> {
  const res = await fetch(`${eventUrl(eventId)}?sendUpdates=${sendUpdates}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`Failed to patch event: ${res.status}`);
}
