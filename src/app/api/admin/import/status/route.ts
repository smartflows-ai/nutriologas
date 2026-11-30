// src/app/api/admin/import/status/route.ts
// Ticket #201: whether the agenda shows "Import from your calendar" for this business and this person. No calendar
// read happens here. Permission "appointments.import"; the business comes from the session.
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { loadImportTenant } from "@/lib/appointment-import-data";
import { requirePermission } from "@/lib/permission-guard";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await requirePermission("appointments.import");
    if (!access.ok) return access.response;
    const tenant = await loadImportTenant(access.tenantId);
    return NextResponse.json({ available: tenant !== null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[GET /api/admin/import/status] Error:", error instanceof Error ? error.name : "error");
    return apiError("internal_error", 500);
  }
}
