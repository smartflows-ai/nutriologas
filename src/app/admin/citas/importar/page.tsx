// src/app/admin/citas/importar/page.tsx
// Ticket #201: "Import from your calendar", for the owner and the assistants. It exists only when the import is on
// for the business (appointments on, Google calendar connected); otherwise it is a 404.
import { notFound } from "next/navigation";
import ImportScreen from "@/components/admin/import/ImportScreen";
import { loadImportTenant } from "@/lib/appointment-import-data";
import { requireAdminPage } from "@/lib/permission-guard";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

/** One value of the address, or nothing when it is missing or repeated. */
function single(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

export default async function ImportFromCalendarPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const session = await requireAdminPage("/admin/citas/importar");
  if (!can(session.user.role, "appointments.import")) notFound();
  if (!(await loadImportTenant(session.user.tenantId))) notFound();
  // #225: "Importar" on an agenda event opens here on that event; ImportScreen checks both values (import-focus.ts).
  return <ImportScreen focusDay={single(searchParams.day)} focusEvent={single(searchParams.event)} />;
}
