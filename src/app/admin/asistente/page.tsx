// src/app/admin/asistente/page.tsx
import ChatAssistant from "@/components/chat/ChatAssistant";
import { requireAdminPage } from "@/lib/permission-guard";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { Bot, Zap } from "lucide-react";
import { getTranslationServer } from "@/i18n/server";
import { dashboardBlocks } from "@/lib/dashboard/layout";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { suggestionKeys, todayItems } from "@/lib/assistant/today";
import { loadTodayCounts } from "@/lib/assistant/today-data";

export default async function AsistentePage() {
  const t = getTranslationServer();
  const session = await requireAdminPage("/admin/asistente");
  const tenantId = session.user.tenantId;
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: {
      name: true,
      isAssistantEnabled: true,
      vertical: true,
      isBookingEnabled: true,
      timeZone: true,
      connectedApps: { select: { provider: true } },
    },
  });

  if (!tenant?.isAssistantEnabled) {
    return (
      <div className="flex flex-col items-center text-center p-8 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
        <Bot size={32} className="text-[color:var(--primary-text)] mb-4" />
        <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mb-2">{t.crm.assistant.disabledTitle}</h2>
        <p className="text-gray-500 dark:text-gray-400 max-w-md mb-6">{t.crm.assistant.disabledDesc}</p>
        <Link href="/admin/apps" className="btn-primary inline-flex items-center gap-2 min-h-11">
          <Zap size={18} />
          {t.crm.assistant.reactivateBtn}
        </Link>
      </div>
    );
  }

  const blocks = dashboardBlocks({
    vertical: tenant.vertical,
    isBookingEnabled: tenant.isBookingEnabled,
    hasWhatsApp: tenant.connectedApps.some((app) => app.provider === "WHATSAPP"),
  });
  const counts = await loadTodayCounts(tenantId, blocks, usableTimeZone(tenant.timeZone), new Date());

  return (
    // data-admin-fill: the admin layout gives this page the full height (no fixed subtraction).
    <div data-admin-fill className="h-full flex flex-col">
      <ChatAssistant
        tenantId={tenantId}
        userId={session.user.id ?? ""}
        tenantName={tenant.name}
        subject={blocks.subject}
        today={counts ? todayItems(blocks, counts) : null}
        suggestions={suggestionKeys(blocks, counts)}
      />
    </div>
  );
}
