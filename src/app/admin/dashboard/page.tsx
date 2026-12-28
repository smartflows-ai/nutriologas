// src/app/admin/dashboard/page.tsx
// The blocks a business sees come from its vertical profile (src/lib/dashboard/layout.ts), never from its name.
import { BarChart3, Check } from "lucide-react";
import type { Words } from "@/components/crm/dashboard/shared";
import StoreSection from "@/components/crm/dashboard/StoreSection";
import TodayPanel from "@/components/crm/dashboard/TodayPanel";
import VisitsSection from "@/components/crm/dashboard/VisitsSection";
import WhatsAppSection from "@/components/crm/dashboard/WhatsAppSection";
import DashboardFilters from "@/components/crm/DashboardFilters";
import { loadDashboard } from "@/lib/dashboard/data";
import { parseRange } from "@/lib/dashboard/period";
import { requireAdminPage } from "@/lib/permission-guard";
import { getLocaleServer, getTranslationServer } from "@/i18n/server";

function SectionTitle({ children, show }: { children: string; show: boolean }) {
  return <h2 className={show ? "text-base font-semibold text-gray-900 dark:text-white mt-8 mb-3" : "sr-only"}>{children}</h2>;
}

export default async function DashboardPage({ searchParams }: { searchParams: { range?: string; subscribed?: string } }) {
  const session = await requireAdminPage("/admin/dashboard");
  const data = await loadDashboard(session.user.tenantId, parseRange(searchParams.range), new Date());
  const t = getTranslationServer();
  const d = t.crm.dashboard;
  const words: Words = { t, d, locale: getLocaleServer() };
  const sections = [data.booking, data.store, data.whatsapp].filter(Boolean).length;

  // A business that sells goods reads its store first.
  const visits = data.booking && (
    <section key="visits">
      <SectionTitle show={sections > 1}>{d.sectionVisits}</SectionTitle>
      <VisitsSection data={data} words={words} />
    </section>
  );
  const store = data.store && (
    <section key="store">
      <SectionTitle show={sections > 1}>{d.sectionStore}</SectionTitle>
      <StoreSection data={data} words={words} />
    </section>
  );

  return (
    <div>
      {/* Mobile: a bar that stays on top, so scrolled content does not run under the menu button. */}
      <div className="md:hidden sticky top-0 z-30 -mx-4 h-16 bg-slate-50 dark:bg-gray-950" aria-hidden="true" />
      {searchParams.subscribed === "true" && (
        <div className="card mb-6 flex items-center gap-3" role="status">
          <Check size={20} className="text-primary shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-white">{d.subscriptionActiveTitle}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{d.subscriptionActiveDesc}</p>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
            <BarChart3 className="text-[color:var(--primary-text)]" size={26} aria-hidden="true" />
            {d.title}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">{d.subtitle}</p>
        </div>
        <DashboardFilters />
      </div>

      {sections === 0 && <p className="card text-sm text-gray-500 dark:text-gray-400">{d.nothingToShow}</p>}

      <TodayPanel data={data} words={words} />

      {data.store ? [store, visits] : [visits, store]}

      {data.whatsapp && (
        <section>
          <SectionTitle show={sections > 1}>{d.sectionWhatsapp}</SectionTitle>
          <WhatsAppSection data={data} words={words} />
        </section>
      )}
    </div>
  );
}
