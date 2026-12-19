// src/app/api/apps/calendar/settings/preview/route.ts
// The count before saving a cancel color (plan importadas-mover-google, P12): how many events of the primary calendar,
// from now to four weeks ahead, already use that color and no active visit links, so they would turn free.
// Admin only; tenantId from the session; the business's own Google key. A failed read says so: the screen still saves.
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { apiError } from "@/lib/api-errors";
import { getAppToken } from "@/lib/connected-apps";
import { fetchCalendarEvents } from "@/lib/google-calendar";
import { CANCEL_COLOR_IDS, cancelSettingsAccess, previewWindow } from "@/lib/calendar-cancel-mode";
import { countCancelColorEvents } from "@/lib/calendar-cancel-rule";
import { eventLinkStatesFor } from "@/lib/calendar-cancel-data";

export const dynamic = "force-dynamic";

const ACCESS_ERROR = { 401: "unauthorized", 403: "forbidden" } as const;

export async function GET(req: NextRequest) {
  const access = cancelSettingsAccess(await getServerSession(authOptions));
  if (!access.ok) return apiError(ACCESS_ERROR[access.status], access.status);
  const colorId = req.nextUrl.searchParams.get("colorId") ?? "";
  if (!(CANCEL_COLOR_IDS as readonly string[]).includes(colorId)) return apiError("cancel_color_invalid", 400);
  try {
    const token = await getAppToken(access.tenantId, "GOOGLE");
    if (!token) return apiError("calendar_not_connected", 404);
    const { timeMin, timeMax } = previewWindow(new Date());
    const events = (await fetchCalendarEvents(token, timeMin, timeMax)).filter(
      (event: any) => typeof event?.id === "string" && event.status !== "cancelled",
    );
    const colored = events.filter((event: any) => event.colorId === colorId);
    const links = await eventLinkStatesFor(access.tenantId, "GOOGLE", colored.map((event: any) => event.id));
    return NextResponse.json({ available: true, count: countCancelColorEvents(colorId, colored, links) });
  } catch (err) {
    console.warn("[calendar/settings/preview] Could not read the calendar:", err instanceof Error ? err.message : "error");
    return NextResponse.json({ available: false, count: 0 });
  }
}
