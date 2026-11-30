// src/app/admin/citas/importar/page.tsx
// Ticket #201: "Import from your calendar", for the owner and the assistants. It exists only when the import is on
// for the business (server switch, appointments on, Google calendar connected); otherwise it is a 404.
import { notFound } from "next/navigation";
import ImportScreen from "@/components/admin/import/ImportScreen";
import { loadImportTenant } from "@/lib/appointment-import-data";
import { requireAdminPage } from "@/lib/permission-guard";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function ImportFromCalendarPage() {
  const session = await requireAdminPage("/admin/citas/importar");
  if (!can(session.user.role, "appointments.import")) notFound();
  if (!(await loadImportTenant(session.user.tenantId))) notFound();
  return <ImportScreen />;
}
