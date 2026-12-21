// src/app/api/admin/import/route.ts
// Ticket #201: checks ("preview") or saves ("import") the rows ticked in the import table, in parts of at most
// 50. The server decides: it re-reads every event and checks every row again (appointment-import.ts). Nothing is
// written to the calendar and no message is sent. Permission "appointments.import"; the business comes from the
// session, never from the request. When the import is off for the business, the route answers as if it did not exist.
import { NextRequest, NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { runImport } from "@/lib/appointment-import";
import { importCalendarToken, loadImportTenant, realImportDeps } from "@/lib/appointment-import-data";
import { importRequestSchema } from "@/lib/import-rows";
import { requirePermission } from "@/lib/permission-guard";
import { rateLimited } from "@/lib/rate-limit";

const REQUESTS_PER_MINUTE = 20;
const MINUTE_MS = 60_000;

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const access = await requirePermission("appointments.import");
    if (!access.ok) return access.response;
    const { tenantId, session } = access;

    const tenant = await loadImportTenant(tenantId);
    if (!tenant) return apiError("import_unavailable", 404);
    if (rateLimited(`import:${tenantId}:${session.user.id}`, REQUESTS_PER_MINUTE, MINUTE_MS)) {
      return apiError("too_many_attempts", 429);
    }

    const parsed = importRequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return apiError("validation_failed", 400);

    const token = await importCalendarToken(tenantId);
    if (!token) return apiError("calendar_read_failed", 503);

    const result = await runImport(
      parsed.data,
      { tenantId, now: new Date(), reminderLeadMinutes: tenant.reminderLeadMinutes, minorsPolicy: tenant.minorsPolicy, zone: tenant.timeZone },
      realImportDeps(tenant, token)
    );
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[POST /api/admin/import] Error:", error instanceof Error ? error.name : "error");
    return apiError("internal_error", 500);
  }
}
