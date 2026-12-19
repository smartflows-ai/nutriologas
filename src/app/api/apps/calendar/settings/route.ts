// src/app/api/apps/calendar/settings/route.ts
// What happens to a cancelled visit's Google event, per business (plan importadas-mover-google, P12).
// GET: the setting, the colors offered and whether the confirmed color now clashes. PATCH: saves it.
// Admin only (owner, Q20); tenantId from the session. Stored in the Google connection's metadata, no SQL.
import { NextResponse, type NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-errors";
import { googleColorIdFor } from "@/lib/calendar-color";
import {
  cancelColorChoices,
  cancelColorClash,
  cancelSettingInput,
  cancelSettingOf,
  cancelSettingsAccess,
  withCancelSetting,
} from "@/lib/calendar-cancel-mode";

export const dynamic = "force-dynamic";

const ACCESS_ERROR = { 401: "unauthorized", 403: "forbidden" } as const;

const INPUT_ERROR = {
  invalid_mode: "cancel_mode_invalid",
  invalid_color: "cancel_color_invalid",
  confirmed_color: "cancel_color_is_confirmed",
} as const;

async function confirmedColorIdOf(tenantId: string): Promise<string | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { theme: { select: { primaryColor: true } } },
  });
  return googleColorIdFor(tenant?.theme?.primaryColor ?? null);
}

async function googleConnectionOf(tenantId: string) {
  return prisma.connectedApp.findUnique({
    where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
    select: { id: true, metadata: true },
  });
}

export async function GET() {
  const access = cancelSettingsAccess(await getServerSession(authOptions));
  if (!access.ok) return apiError(ACCESS_ERROR[access.status], access.status);
  try {
    const [connection, confirmedColorId] = await Promise.all([
      googleConnectionOf(access.tenantId),
      confirmedColorIdOf(access.tenantId),
    ]);
    if (!connection) return apiError("calendar_not_connected", 404);
    const setting = cancelSettingOf(connection.metadata);
    return NextResponse.json({
      setting,
      choices: cancelColorChoices(confirmedColorId),
      clash: cancelColorClash(setting, confirmedColorId),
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
    const [connection, confirmedColorId] = await Promise.all([
      googleConnectionOf(access.tenantId),
      confirmedColorIdOf(access.tenantId),
    ]);
    if (!connection) return apiError("calendar_not_connected", 404);
    const input = cancelSettingInput(body, confirmedColorId);
    if (!input.ok) return apiError(INPUT_ERROR[input.error], 400);
    const metadata = withCancelSetting(connection.metadata, input.setting, new Date());
    // Scoped by tenant and provider as well as the row id: never another business's connection.
    await prisma.connectedApp.updateMany({
      where: { id: connection.id, tenantId: access.tenantId, provider: "GOOGLE" },
      data: { metadata: metadata as object },
    });
    return NextResponse.json({
      setting: input.setting,
      choices: cancelColorChoices(confirmedColorId),
      clash: cancelColorClash(input.setting, confirmedColorId),
    });
  } catch (err) {
    console.error("[calendar/settings] Could not save the setting:", err instanceof Error ? err.message : "error");
    return apiError("internal_error", 500);
  }
}
