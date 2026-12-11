"use client";
// src/app/admin/apps/page.tsx
// Central hub for managing connected integrations (tenant-level).
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plug, Check, X, ExternalLink, Loader2, Calendar as CalendarIcon, CheckCircle2,
  Bot, MessageSquare, Globe, AlertTriangle, Mail, Lock, ClipboardList, UserSearch} from "lucide-react";
import { useRef } from "react";
import { toggleAssistant, disconnectApp, refreshSidebar, checkWhatsAppDisconnectAction } from "./actions";
import { useTranslation } from "@/i18n";
import { fill, localeFor } from "@/lib/utils";
import { notify } from "@/components/ui/feedback/notify";
import { useCalendarAccount } from "@/hooks/useCalendarAccount";
import ConfirmDialog from "@/components/ui/feedback/ConfirmDialog";
import ProgressLabel from "@/components/ui/ProgressLabel";
import WhatsAppConnectModal from "./WhatsAppConnectModal";
import StatusBadge from "@/components/ui/StatusBadge";

// ── Feature definitions ─────────────────────────────────────────
interface FeatureDef {
  id: string;
  name: string;
  description: string;
  icon: string | React.ReactNode;
  comingSoon?: boolean;
  isInternalToggle?: boolean;
  // Registry id (src/lib/capabilities.ts) when the tool is plan-gated
  capabilityId?: string;
  // Plan-gated feature listed inside this card (registry id)
  subCapabilityId?: string;
  providers: {
    id: string; // e.g., 'GOOGLE', 'MICROSOFT'
    name: string;
    connectUrl: string;
    isCustomAction?: boolean;
  }[];
}

const FEATURES: FeatureDef[] = [
  {
    id: "assistant",
    name: "Asistente IA",
    description: "Responde dudas, atiende citas y explica Faqs automáticamente.",
    icon: <Bot size={22} />,
    isInternalToggle: true,
    providers: []
  },

  {
    id: "calendar",
    name: "Calendario",
    description: "Sincronización de citas, lectura de eventos y agenda.",
    icon: <CalendarIcon size={22} />,
    providers: [
      { id: "GOOGLE", name: "Google", connectUrl: "/api/apps/oauth/google/start" },
      // { id: "MICROSOFT", name: "Outlook", connectUrl: "/api/apps/oauth/microsoft/start" },
    ]
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    description: "Mensajería y atención automatizada a clientes vía WhatsApp.",
    icon: <MessageSquare size={22} />,
    comingSoon: false,
    // Plan-gated feature inside this card (its own registry id); shown as a line when the plan locks it.
    subCapabilityId: "confirmations",
    providers: [
      { id: "WHATSAPP", name: "WhatsApp", connectUrl: "#", isCustomAction: true }
    ]
  },
  {
    id: "social",
    name: "Campañas Sociales",
    description: "Genera y publica contenido automático con IA en Facebook e Instagram.",
    icon: <Globe size={22} />,
    capabilityId: "social-campaign",
    providers: [
      { id: "FACEBOOK", name: "Meta (Facebook/Instagram)", connectUrl: "/api/apps/oauth/facebook/start" }
    ]
  },
  // Plan-gated tools with no app to connect: shown as store cards only while the plan locks them.
  {
    id: "history",
    name: "Historial de pacientes",
    description: "Consulta el historial completo de cada paciente o cliente y sus notas.",
    icon: <ClipboardList size={22} />,
    capabilityId: "history",
    providers: []
  },
  {
    id: "patients",
    name: "Pacientes",
    description: "Perfiles de pacientes que el asistente de WhatsApp registra.",
    icon: <UserSearch size={22} />,
    capabilityId: "patients",
    providers: []
  },
];

// ── Connected app state from API ─────────────────────────────────
interface ConnectedAppInfo {
  provider: string;
  scopes: string | null;
  connectedAt: string;
  // Facebook / Meta extras (safe fields only — no tokens)
  pageName?: string;
  igLinked?: boolean;
}

const WA_CHECK_EVERY_MS = 3000;
const WA_CHECK_MAX = 40; // about two minutes

/** Checks every few seconds until the WhatsApp line is removed. Throws when a check fails or the time runs out. */
async function waitForWhatsAppRemoval(): Promise<void> {
  for (let i = 0; i < WA_CHECK_MAX; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, WA_CHECK_EVERY_MS));
    const res = await checkWhatsAppDisconnectAction();
    if (res.status === "removed" || res.status === "idle") return;
  }
  throw new Error("disconnect_timeout");
}

export default function AppsPage() {
  const { t, lang } = useTranslation();
  const router = useRouter();
  const calendarAccount = useCalendarAccount();
  const [apps, setApps] = useState<ConnectedAppInfo[]>([]);
  const [planLocked, setPlanLocked] = useState<string[]>([]);
  // Owner-activated plan tools: "locked" | "available" | "active" | "hidden" (see src/lib/capabilities.ts)
  const [toolStatuses, setToolStatuses] = useState<Record<string, string>>({});
  const [togglingTool, setTogglingTool] = useState<string | null>(null);
  const [isAssistantEnabled, setIsAssistantEnabled] = useState(false);
  const [togglingAssistant, setTogglingAssistant] = useState(false);
  const [loading, setLoading] = useState(true);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [whatsappModalOpen, setWhatsappModalOpen] = useState(false);

  // Disconnecting asks first (danger): the app to disconnect, and why the last try failed (shown inside the dialog).
  const [disconnectAsk, setDisconnectAsk] = useState<string | null>(null);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  const toggleTool = async (id: string, enabled: boolean) => {
    setTogglingTool(id);
    try {
      const res = await fetch(`/api/apps/tools/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!res.ok) throw new Error("toggle");
      await fetchApps();
      await refreshSidebar();
    } catch {
      notify.error(t.integrationsUi.assistantToggleFailed);
    } finally {
      setTogglingTool(null);
    }
  };

  const fetchApps = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/apps", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setApps(data.apps ?? []);
        setPlanLocked(data.planLocked ?? []);
        setToolStatuses(data.toolStatuses ?? {});
        setIsAssistantEnabled(data.isAssistantEnabled ?? false);
      }
    } catch (e) {
      console.error("Error loading apps:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchApps();

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const err = params.get("error");
      if (err) {
        // A code from the sign-in redirect: a known one says what happened, any other only that it failed.
        const known: Record<string, string> = {
          no_pages: t.integrationsUi.metaNoPages,
          no_email: t.integrationsUi.metaNoEmail,
          user_not_found: t.integrationsUi.metaUserNotFound,
        };
        notify.error(known[err] ?? t.integrationsUi.metaErrorTitle);
      }
    }
  }, []);

  const disconnectSteps = [
    t.integrationsUi.disconnectStepClosing,
    t.integrationsUi.disconnectStepWaiting,
    t.integrationsUi.disconnectStepRemoving,
    t.integrationsUi.disconnectStepFinishing,
  ];

  const handleDisconnect = (provider: string) => {
    setDisconnectError(null);
    setDisconnectAsk(provider);
  };

  const runDisconnect = async (provider: string) => {
    setDisconnecting(provider);
    setDisconnectError(null);
    try {
      if (provider === "WHATSAPP") {
        // Step 1 answers at once; then short checks wait for Evolution to close the session and remove the line.
        const started = await disconnectApp(provider);
        if (started && started.status !== "removed") await waitForWhatsAppRemoval();
      } else {
        await disconnectApp(provider);
      }
      setApps((prev) => prev.filter((a) => a.provider !== provider));
      setDisconnectAsk(null);
    } catch (err) {
      setDisconnectError(err instanceof Error && err.message === "disconnect_timeout" ? t.integrationsUi.disconnectTimeout : t.integrationsUi.disconnectFailed);
    } finally {
      setDisconnecting(null);
    }
  };

  // Helper to find a matching active connection for a given feature
  const getActiveConnectionForFeature = (feat: FeatureDef) => {
    const providerIds = feat.providers.map(p => p.id);
    return apps.find(a => providerIds.includes(a.provider));
  };

  const getProviderName = (providerId: string) => {
    if (providerId === 'GOOGLE') return 'Google Calendar';
    if (providerId === 'MICROSOFT') return 'Outlook';
    if (providerId === 'WHATSAPP') return 'WhatsApp';
    if (providerId === 'FACEBOOK') return 'Facebook';
    return providerId;
  };

  return (
    <div>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
          <Plug className="text-primary" size={26} />
          {t.crm.apps.title}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
          {t.crm.apps.subtitle}
        </p>
      </div>

      {/* Info Banner */}
      <div className="mb-6 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-4">
        <p className="text-sm text-gray-700 dark:text-gray-200">
          {t.crm.apps.banner}
        </p>
      </div>

      {/* Cards grid */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="animate-spin text-primary" size={32} />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((feat) => {
            const activeConn = getActiveConnectionForFeature(feat);
            const isConnected = feat.isInternalToggle ? isAssistantEnabled : !!activeConn;
            const isDisconnecting = activeConn ? disconnecting === activeConn.provider : false;
            const toolState = feat.capabilityId ? toolStatuses[feat.capabilityId] : undefined;
            const toolActive = toolState === "active";
            const lockedByPlan = !!feat.capabilityId && (toolState ? toolState === "locked" : planLocked.includes(feat.capabilityId));
            const subLockedByPlan = !!feat.subCapabilityId && planLocked.includes(feat.subCapabilityId);
            // Tools with no app to connect only appear here while the plan locks them.
            // Tools with no app to connect stay in the store while the business has them (locked, available or active).
            if (!lockedByPlan && feat.providers.length === 0 && !feat.isInternalToggle && (!toolState || toolState === "hidden")) return null;

            return (
              <div
                key={feat.id}
                className={`flex flex-col relative rounded-xl border bg-white dark:bg-gray-900 overflow-hidden transition-all ${isConnected ? "border-gray-200 dark:border-gray-800" : feat.comingSoon ? "border-gray-100 opacity-60" : "border-gray-200"
                  }`}
              >
                {/* Gradient top bar */}
                <div className={`h-1.5 bg-primary`} />

                <div className="p-5 flex flex-col flex-1">
                  {/* Icon + Name */}
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-[color:var(--on-primary)] shrink-0`}>
                        {feat.icon}
                      </div>
                      <div>
                        <h3 className="font-semibold text-gray-900 dark:text-white text-sm">{(t.crm.apps.features as any)[feat.id]?.name || feat.name}</h3>
                        {feat.comingSoon && (
                          <span className="text-xs font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-full">
                            {t.crm.apps.comingSoon}
                          </span>
                        )}
                      </div>
                    </div>

                    {(isConnected || toolActive) && (
                      <StatusBadge icon={Check}>{toolActive ? t.crm.apps.toolActive : t.crm.apps.connected}</StatusBadge>
                    )}
                  </div>

                  {/* Description */}
                  <p className="text-xs text-gray-500 mb-4 leading-relaxed flex-1">{(t.crm.apps.features as any)[feat.id]?.desc || feat.description}</p>

                  {subLockedByPlan && (
                    <p className="mb-4 flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">
                      <Lock size={12} strokeWidth={2} className="shrink-0 text-gray-400" aria-hidden="true" />
                      {t.crm.apps.includesConfirmations}
                    </p>
                  )}

                  {/* Connected info */}
                  {isConnected && activeConn && (
                    <div className="mb-4 p-2.5 bg-gray-50 dark:bg-gray-950 rounded-lg border border-gray-100 space-y-1.5">
                      <p className="text-[11px] font-medium text-gray-700 dark:text-gray-200 flex items-center gap-1.5">
                        <Plug size={12} className="text-primary" />
                        {t.crm.apps.using} {getProviderName(activeConn.provider)}
                        {activeConn.provider === "FACEBOOK" && activeConn.pageName && (
                          <span className="font-semibold text-gray-900 dark:text-white truncate max-w-[120px]">{activeConn.pageName}</span>
                        )}
                      </p>

                      {/* Calendar account: lets the admin check it is the right calendar */}
                      {calendarAccount?.email && activeConn.provider === calendarAccount.provider && (
                        <p
                          className="text-xs text-gray-600 dark:text-gray-300 flex items-center gap-1.5 min-w-0"
                          title={`${t.crm.apps.linkedAccount}: ${calendarAccount.email}`}
                        >
                          <Mail size={12} strokeWidth={1.5} className="shrink-0 text-gray-500 dark:text-gray-400" aria-label={t.crm.apps.linkedAccount} />
                          <span className="truncate">{calendarAccount.email}</span>
                        </p>
                      )}

                      {/* Instagram Business Account status for Meta card */}
                      {activeConn.provider === "FACEBOOK" && (
                        activeConn.igLinked ? (
                          <p className="text-xs font-medium flex items-center gap-1 text-pink-600 dark:text-pink-400">
                            <Check size={10} className="shrink-0" />
                            {t.integrationsUi.igLinked}
                          </p>
                        ) : (
                          <p className="text-xs flex items-center gap-1 text-amber-600 dark:text-amber-400">
                            <AlertTriangle size={10} className="shrink-0" />
                            {t.integrationsUi.igMissing}
                          </p>
                        )
                      )}

                      {/* Outlook connected before write access: bookings cannot sync until reconnected */}
                      {activeConn.provider === "MICROSOFT" && !activeConn.scopes?.includes("Calendars.ReadWrite") && (
                        <p className="text-xs flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <AlertTriangle size={10} className="shrink-0" />
                          {t.integrationsUi.outlookReconnect}
                        </p>
                      )}

                      <p className="text-xs text-gray-400">
                        {t.crm.apps.linkedOn} {new Date(activeConn.connectedAt).toLocaleDateString(localeFor(lang), { day: "numeric", month: "short", year: "numeric" })}
                      </p>
                    </div>
                  )}

                  {/* Plan legend: tool is above the tenant's plan (decision D3: show with upsell) */}
                  {lockedByPlan && (
                    <div className="mb-4 flex items-start gap-2 p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-xs text-gray-600 dark:text-gray-300">
                      <Lock size={12} strokeWidth={2} className="shrink-0 mt-0.5 text-gray-400" aria-hidden="true" />
                      <span>{t.crm.apps.planLockedLegend}</span>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="mt-auto">
                    {feat.comingSoon ? (
                      <button disabled className="w-full px-3 py-2 bg-gray-100 text-gray-400 text-xs font-medium rounded-lg cursor-not-allowed">
                        {t.crm.apps.notAvailable}
                      </button>
                    ) : feat.isInternalToggle ? (
                      <button
                        onClick={async () => {
                          if (feat.id === "assistant") {
                            setTogglingAssistant(true);
                            try {
                              await toggleAssistant(!isAssistantEnabled);
                              setIsAssistantEnabled(!isAssistantEnabled);
                              if (!isAssistantEnabled) {
                                await refreshSidebar();
                                router.push("/admin/asistente");
                              }
                            } catch (e) {
                              notify.error(t.integrationsUi.assistantToggleFailed);
                            } finally {
                              setTogglingAssistant(false);
                            }
                          }
                        }}
                        disabled={togglingAssistant}
                        className={`w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors disabled:opacity-50 ${isAssistantEnabled ? "border border-transparent text-[color:var(--feedback-danger)] hover:border-[color:var(--feedback-danger-soft)] hover:bg-[color:var(--feedback-danger-soft)]" : "bg-primary text-[color:var(--on-primary)] hover:bg-primary/90"}`}
                      >
                        {togglingAssistant ? <Loader2 size={14} className="animate-spin" /> : (isAssistantEnabled ? <X size={14} /> : <Check size={14} />)}
                        {isAssistantEnabled ? t.crm.apps.disableAssistant : t.crm.apps.enableAssistant}
                      </button>
                    ) : isConnected && activeConn ? (
                      <button
                        onClick={() => handleDisconnect(activeConn.provider)}
                        disabled={isDisconnecting}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 border border-transparent text-[color:var(--feedback-danger)] text-xs font-medium rounded-lg hover:border-[color:var(--feedback-danger-soft)] hover:bg-[color:var(--feedback-danger-soft)] transition-colors disabled:cursor-wait"
                      >
                        {isDisconnecting ? (
                          <ProgressLabel active steps={disconnectSteps} />
                        ) : (
                          <>
                            <X size={14} aria-hidden="true" />
                            {t.crm.apps.disconnect} {getProviderName(activeConn.provider)}
                          </>
                        )}
                      </button>
                    ) : toolState === "available" || toolState === "active" ? (
                      <button
                        onClick={() => toggleTool(feat.capabilityId!, !toolActive)}
                        disabled={togglingTool === feat.capabilityId}
                        className={`w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors disabled:opacity-50 ${toolActive ? "border border-transparent text-[color:var(--feedback-danger)] hover:border-[color:var(--feedback-danger-soft)] hover:bg-[color:var(--feedback-danger-soft)]" : "bg-primary text-[color:var(--on-primary)] hover:bg-primary/90"}`}
                      >
                        {togglingTool === feat.capabilityId ? <Loader2 size={14} className="animate-spin" /> : (toolActive ? <X size={14} /> : <Check size={14} />)}
                        {toolActive ? t.crm.apps.toolDeactivate : t.crm.apps.toolActivate}
                      </button>
                    ) : lockedByPlan ? (
                      <p className="w-full text-center px-3 py-2 border border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-300 text-xs font-medium rounded-lg">
                        {t.crm.apps.contactTeam}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <p className="text-[11px] font-medium text-gray-400 text-center mb-1">
                          {t.crm.apps.chooseOption}
                        </p>
                        <div className="flex flex-col gap-2">
                          {feat.providers.map(p => (
                            p.isCustomAction ? (
                              <button
                                key={p.id}
                                onClick={() => setWhatsappModalOpen(true)}
                                className="w-full flex items-center justify-center gap-1.5 px-2 py-2 bg-white dark:bg-gray-900 border border-gray-200 text-gray-700 dark:text-gray-200 text-xs font-semibold rounded-lg hover:border-primary hover:text-primary transition-colors"
                              >
                                {t.crm.apps.connect} {p.name}
                              </button>
                            ) : (
                              <a
                                key={p.id}
                                href={p.connectUrl}
                                className="w-full flex items-center justify-center gap-1.5 px-2 py-2 bg-white dark:bg-gray-900 border border-gray-200 text-gray-700 dark:text-gray-200 text-xs font-semibold rounded-lg hover:border-primary hover:text-primary transition-colors"
                              >
                                {t.crm.apps.connect} {p.name}
                              </a>
                            )
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {whatsappModalOpen && (
        <WhatsAppConnectModal
          onClose={() => setWhatsappModalOpen(false)}
          onSuccess={async () => {
            fetchApps();
            await refreshSidebar();
            router.refresh();
            router.push("/admin/whatsapp");
          }}
        />
      )}

      {/* Disconnecting is hard to redo (the QR or the authorization again): it asks, stays busy, and says why it failed. */}
      {disconnectAsk && (
        <ConfirmDialog
          title={fill(t.integrationsUi.disconnectNamedTitle, { provider: getProviderName(disconnectAsk) })}
          description={
            // While WhatsApp disconnects (up to two minutes) the dialog shows the same steps as the card behind it.
            disconnecting === "WHATSAPP" && disconnectAsk === "WHATSAPP" ? (
              <ProgressLabel active steps={disconnectSteps} />
            ) : (
              t.integrationsUi.disconnectConsequence
            )
          }
          confirmLabel={`${t.crm.apps.disconnect} ${getProviderName(disconnectAsk)}`}
          tone="danger"
          busy={disconnecting === disconnectAsk}
          error={disconnectError}
          onConfirm={() => runDisconnect(disconnectAsk)}
          onCancel={() => setDisconnectAsk(null)}
        />
      )}
    </div>
  );
}
