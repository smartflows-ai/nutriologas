// src/app/api/apps/calendar/settings/route.ts
// The business's Google calendar settings (plan importadas-mover-google): what happens to a cancelled visit's event
// (P12), the color of the visits the app puts in the calendar (§C) and the confirmed visits' color (§C v12; null: the
// tone nearest to the brand). GET: the three and the brand color, so the window names the default. PATCH: saves the
// three, checked together (they always differ), and the switches "Respetar los colores a mano" and
// "Pintar también mis citas importadas" (plan colores-cita-espejo, off when missing).
// Admin only (owner, Q20); tenantId from the session. Stored in the Google connection's metadata, no SQL.
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-errors";
import { cancelSettingsAccess, sameCancelSetting, withCancelSetting } from "@/lib/calendar-cancel-mode";
import {
  calendarColorsOf,
  calendarSettingsInput,
  handColorsOf,
  paintImportedOf,
  withConfirmedColor,
  withEventColor,
  withHandColors,
  withPaintImported,
} from "@/lib/calendar-event-color";

export const dynamic = "force-dynamic";

const ACCESS_ERROR = { 401: "unauthorized", 403: "forbidden" } as const;

const INPUT_ERROR = {
  invalid_mode: "cancel_mode_invalid",
  invalid_color: "cancel_color_invalid",
  invalid_event_color: "event_color_invalid",
  invalid_confirmed_color: "confirmed_color_invalid",
  invalid_hand_colors: "hand_colors_invalid",
  invalid_paint_imported: "hand_colors_invalid",
  same_color: "calendar_colors_same",
} as const;

async function googleConnectionOf(tenantId: string) {
  return prisma.connectedApp.findUnique({
    where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
    select: { id: true, metadata: true },
  });
}

/** The brand's primary color (null when the business has no theme): the source of the default confirmed color. */
async function brandColorOf(tenantId: string): Promise<string | null> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { theme: { select: { primaryColor: true } } } });
  return tenant?.theme?.primaryColor ?? null;
}

export async function GET() {
  const access = cancelSettingsAccess(await getServerSession(authOptions));
  if (!access.ok) return apiError(ACCESS_ERROR[access.status], access.status);
  try {
    const connection = await googleConnectionOf(access.tenantId);
    if (!connection) return apiError("calendar_not_connected", 404);
    const colors = calendarColorsOf(connection.metadata);
    return NextResponse.json({
      setting: colors.cancel,
      eventColorId: colors.eventColorId,
      confirmedColorId: colors.confirmedColorId,
      handColors: handColorsOf(connection.metadata),
      paintImported: paintImportedOf(connection.metadata),
      brandColor: await brandColorOf(access.tenantId),
    });
  } catch (err) {
    console.error("[calendar/settings] Could not read the setting:", err instanceof Error ? err.message : "error");
    return apiError("internal_error", 500);
  }
}

export async function PATCH(req: NextRequest) {
  const access = cancelSettingsAccess(await getServerSession(authOptions));
  if (!access.ok) return apiError(ACCESS_ERROR[access.status], access.status);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return apiError("cancel_mode_invalid", 400);
  }
  try {
    const connection = await googleConnectionOf(access.tenantId);
    if (!connection) return apiError("calendar_not_connected", 404);
    const stored = calendarColorsOf(connection.metadata);
    const input = calendarSettingsInput(body, {
      ...stored,
      handColors: handColorsOf(connection.metadata),
      paintImported: paintImportedOf(connection.metadata),
    });
    if (!input.ok) return apiError(INPUT_ERROR[input.error], 400);
    // The cancel time is the floor of the sweeper's locks (P11): it only moves when the cancel setting itself changes.
    const withCancel = sameCancelSetting(stored.cancel, input.setting)
      ? connection.metadata
      : withCancelSetting(connection.metadata, input.setting, new Date());
    // The hand-colors switch (plan color-de-cita) is saved like the colors: it never moves the cancel time.
    const metadata = withPaintImported(
      withHandColors(
        withConfirmedColor(withEventColor(withCancel, input.eventColorId), input.confirmedColorId),
        input.handColors,
      ),
      input.paintImported,
    );
    // Scoped by tenant and provider as well as the row id: never another business's connection.
    await prisma.connectedApp.updateMany({
      where: { id: connection.id, tenantId: access.tenantId, provider: "GOOGLE" },
      data: { metadata: metadata as object },
    });
    return NextResponse.json({
      setting: input.setting,
      eventColorId: input.eventColorId,
      confirmedColorId: input.confirmedColorId,
      handColors: input.handColors,
      paintImported: input.paintImported,
    });
  } catch (err) {
    console.error("[calendar/settings] Could not save the setting:", err instanceof Error ? err.message : "error");
    return apiError("internal_error", 500);
  }
}
