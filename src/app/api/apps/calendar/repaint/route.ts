// src/app/api/apps/calendar/repaint/route.ts
// The one-time brush "Pintar mis citas por venir" (plan colores-cita-espejo, part B; owner D2, D9). GET counts what a press
// would paint, without writing; POST paints it. ADMIN only, with Google connected; the tenant comes from the session,
// never from the request (there is no body). Rules: src/lib/calendar-repaint-core.ts. Error codes the screen translates
// (fullstack2): calendar_repaint_google_required, calendar_repaint_rate_limited, calendar_repaint_failed.
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { apiError } from "@/lib/api-errors";
import { cancelSettingsAccess } from "@/lib/calendar-cancel-mode";
import { REPAINT_GOOGLE_REQUIRED } from "@/lib/calendar-repaint-core";
import { countRepaint, runRepaint } from "@/lib/calendar-repaint-sync";
import { rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ACCESS_ERROR = { 401: "unauthorized", 403: "forbidden" } as const;
// A press writes to the business's calendar: a person needs a few, a runaway loop is stopped.
const COUNTS_PER_MINUTE = 10;
const PAINTS_PER_MINUTE = 3;

function repaintError(code: "calendar_repaint_google_required" | "calendar_repaint_rate_limited" | "calendar_repaint_failed", status: number) {
  return NextResponse.json({ error: code }, { status });
}

async function hasGoogle(tenantId: string): Promise<boolean> {
  const connection = await prisma.connectedApp.findUnique({
    where: { tenantId_provider: { tenantId, provider: "GOOGLE" } },
    select: { id: true },
  });
  return connection !== null;
}

function failureOf(err: unknown) {
  if (err instanceof Error && err.message === REPAINT_GOOGLE_REQUIRED) return repaintError(REPAINT_GOOGLE_REQUIRED, 409);
  console.error("[calendar/repaint] Could not repaint:", err instanceof Error ? err.message : "error");
  return repaintError("calendar_repaint_failed", 502);
}

export async function GET() {
  const access = cancelSettingsAccess(await getServerSession(authOptions));
  if (!access.ok) return apiError(ACCESS_ERROR[access.status], access.status);
  if (rateLimited(`calendar-repaint-count:${access.tenantId}`, COUNTS_PER_MINUTE, 60_000)) return repaintError("calendar_repaint_rate_limited", 429);
  try {
    if (!(await hasGoogle(access.tenantId))) return repaintError(REPAINT_GOOGLE_REQUIRED, 409);
    return NextResponse.json(await countRepaint(access.tenantId, new Date()));
  } catch (err) {
    return failureOf(err);
  }
}

export async function POST() {
  const access = cancelSettingsAccess(await getServerSession(authOptions));
  if (!access.ok) return apiError(ACCESS_ERROR[access.status], access.status);
  if (rateLimited(`calendar-repaint:${access.tenantId}`, PAINTS_PER_MINUTE, 60_000)) return repaintError("calendar_repaint_rate_limited", 429);
  try {
    if (!(await hasGoogle(access.tenantId))) return repaintError(REPAINT_GOOGLE_REQUIRED, 409);
    return NextResponse.json(await runRepaint(access.tenantId, new Date()));
  } catch (err) {
    return failureOf(err);
  }
}
