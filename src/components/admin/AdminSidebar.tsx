"use client";
// src/components/admin/AdminSidebar.tsx
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Image,
  Palette,
  Calendar,
  Star,
  Bot,
  LogOut,
  Menu,
  X,
  Plug,
  MessageSquare,
  HelpCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Facebook,
  Globe,
  Building2,
  CalendarCheck,
  ClipboardList,
  Users,
  UserSearch
} from "lucide-react";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { visibleCapabilities, toCapabilityPlan, type CapabilityContext } from "@/lib/capabilities";
import { ADMIN_ROLE, STAFF_ROLE, canAccessAdminPath } from "@/lib/permissions";
import SignOutButton from "@/components/admin/SignOutButton";
import CreditsBadge from "@/components/admin/CreditsBadge";

interface Props {
  userName?: string | null;
  role: string;
  tenantName?: string | null;
  isAssistantEnabled: boolean;
  isTriageEnabled?: boolean;
  isBookingEnabled?: boolean;
  vertical?: string;
  plan?: string;
  connectedApps: string[];
  enabledTools?: string[];
}

import { useTranslation } from "@/i18n";
import HelpCountBadge from "@/components/admin/whatsapp/HelpCountBadge";

interface NavItem {
  href: string;
  label: string;
  icon: any;
  isAssistant?: boolean;
  isTriage?: boolean;
  isBooking?: boolean;
  isOrders?: boolean;
  providersReq?: string[];
}

interface NavCategory {
  title: string;
  items: NavItem[];
}

export default function AdminSidebar({ 
  userName,
  role,
  tenantName,
  isAssistantEnabled, 
  isTriageEnabled = false, 
  isBookingEnabled = true,
  vertical = "ECOMMERCE",
  plan = "STARTER",
  connectedApps,
  enabledTools = []
}: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { t } = useTranslation();

  // What this business offers (orders, services first, customer group name); see src/lib/vertical-profile.ts
  const profile = getVerticalProfile(vertical, isBookingEnabled);

  const baseCategories: NavCategory[] = [
    {
      title: t.admin.generalSection,
      items: [
        { href: "/admin/dashboard", label: t.admin.dashboard, icon: LayoutDashboard },
        { href: "/admin/historial", label: t.crm.history.subjects[profile.subject].nav, icon: ClipboardList, isBooking: true },
        { href: "/admin/pacientes", label: t.crm.triage.title, icon: UserSearch, isTriage: true },
        { href: "/admin/pedidos", label: t.admin.orders, icon: ShoppingBag, isOrders: true },
        { href: "/admin/productos", label: profile.serviceFirst ? t.adminUi.servicesNav : t.admin.products, icon: Package },
        { href: "/admin/reviews", label: t.admin.reviews, icon: Star },
      ],
    },
    {
      title: t.admin.websiteSection,
      items: [
        { href: "/admin/negocio", label: t.admin.business, icon: Building2 },
        { href: "/admin/equipo", label: t.admin.team, icon: Users },
        { href: "/admin/carrusel", label: t.admin.carousel, icon: Image },
        { href: "/admin/apariencia", label: t.admin.appearance, icon: Palette },
        { href: "/admin/faq", label: t.admin.faq, icon: HelpCircle },
      ],
    },
    {
      title: t.admin.appsSection,
      items: [
        { href: "/admin/apps", label: t.admin.store, icon: Plug },
        { href: "/admin/citas", label: t.admin.appointments, icon: CalendarCheck, isBooking: true },
        { href: "/admin/asistente", label: t.admin.aiAssistant, icon: Bot, isAssistant: true },
        { href: "/admin/whatsapp", label: t.admin.whatsapp, icon: MessageSquare, providersReq: ["WHATSAPP"] },
        { href: "/admin/social-campaign", label: t.admin.socialCampaigns, icon: Globe, providersReq: ["FACEBOOK"] },
      ],
    },
  ];

  // Close sidebar on route change (mobile nav)
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Prevent body scroll when sidebar open on mobile
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // ── Filtrado Dinamico de Menu ──
  // Which routes this tenant sees: src/lib/capabilities.ts (plan is not enforced yet, so START).
  const capabilityCtx: CapabilityContext = {
    vertical,
    plan: toCapabilityPlan(plan),
    isBookingEnabled,
    isAssistantEnabled,
    isTriageEnabled,
    connectedApps,
    enabledTools,
  };
  // Tools above the plan are not listed here; they appear in the App Store with a legend.
  const visibleRoutes = new Set(visibleCapabilities(capabilityCtx).map((c) => c.route));
  // On top of the plan: the role must be allowed to open the section (src/lib/permissions.ts).
  // A section left with no items is dropped (ADMIN always keeps at least one item in each).
  const navCategories = baseCategories
    .map(category => ({
      ...category,
      items: category.items.filter(item => visibleRoutes.has(item.href) && canAccessAdminPath(role, item.href)),
    }))
    .filter(category => category.items.length > 0);
  // Credits are billing, ADMIN only (the badge calls /api/credits, which answers 403 to anyone else).
  const showCredits = role === ADMIN_ROLE;
  // STAFF sees its role name under its own name, by business vertical ("Asistente" in health). ADMIN sees nothing new.
  const staffTitleLabel = role === STAFF_ROLE ? t.staffUi.titles[profile.staffTitle] : null;

  // ── Mobile sidebar content (always full) ──
  const mobileSidebarContent = (
    <div className="flex flex-col h-full bg-white/70 dark:bg-gray-950/70 border-r border-gray-100 dark:border-transparent">
      <div className="px-6 py-6 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="font-semibold text-xl text-[color:var(--primary-text)] tracking-tight truncate">{tenantName || t.storefrontUi.storeFallback}</h1>
          <p className="text-xs text-gray-400 font-medium truncate max-w-[160px] mt-0.5">{userName}</p>
          {staffTitleLabel && <p className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[160px]">{staffTitleLabel}</p>}
        </div>
        <button
          className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          onClick={() => setOpen(false)}
          aria-label={t.admin.closeMenu}
        >
          <X size={20} />
        </button>
      </div>
      <nav className="flex-1 px-4 py-6 space-y-6 overflow-y-auto">
        {navCategories.map((category) => (
          <div key={category.title}>
            <h3 className="px-2 text-xs font-semibold text-gray-400 dark:text-gray-500 mb-2">
              {category.title}
            </h3>
            <div className="space-y-1">
              {category.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link key={href} href={href}
                    onClick={() => setOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 group relative
                      ${active
                        ? "bg-gray-100 dark:bg-gray-800 text-[color:var(--primary-text)] font-semibold"
                        : "text-gray-600 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-gray-800/80 hover:text-gray-900 dark:hover:text-gray-200"}`}
                  >
                    {active && <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[var(--primary-text)] rounded-r-full" />}
                    <Icon size={18} className={active ? "text-[color:var(--primary-text)]" : "text-gray-400 dark:text-gray-500 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors"} />
                    {label}
                    {href === "/admin/whatsapp" && <HelpCountBadge />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="px-3 pb-4 space-y-2">
        {showCredits && <CreditsBadge />}
        <SignOutButton><LogOut size={18} /> {t.admin.signOut}</SignOutButton>
      </div>
    </div>
  );

  // ── Desktop sidebar content (collapse-aware) ──
  const desktopSidebarContent = (
    <div className="flex flex-col h-full bg-white/70 dark:bg-gray-950/70 border-r border-gray-100 dark:border-transparent overflow-hidden">
      {/* Brand + collapse toggle */}
      <div className={`py-6 border-b border-gray-100 dark:border-gray-800 flex items-center ${collapsed ? "justify-center px-2" : "justify-between px-6"}`}>
        {!collapsed && (
          <div className="min-w-0">
            <h1 className="font-semibold text-xl text-[color:var(--primary-text)] tracking-tight truncate">{tenantName || t.storefrontUi.storeFallback}</h1>
            <p className="text-xs text-gray-400 font-medium truncate max-w-[160px] mt-0.5">{userName}</p>
            {staffTitleLabel && <p className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[160px]">{staffTitleLabel}</p>}
          </div>
        )}
        <button
          onClick={() => setCollapsed(c => !c)}
          aria-label={collapsed ? t.admin.expandMenu : t.admin.collapseMenu}
          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex-shrink-0"
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-6 space-y-6 overflow-y-auto">
        {navCategories.map((category) => (
          <div key={category.title}>
            {!collapsed && (
              <h3 className="px-2 text-xs font-semibold text-gray-400 dark:text-gray-500 mb-2">
                {category.title}
              </h3>
            )}
            {collapsed && <div className="mb-2 border-t border-gray-100 dark:border-gray-800" />}
            <div className="space-y-1">
              {category.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link key={href} href={href} title={collapsed ? label : undefined}
                    className={`flex items-center rounded-xl text-sm font-medium transition-all duration-200 group relative
                      ${collapsed ? "justify-center p-2.5" : "gap-3 px-3 py-2.5"}
                      ${active
                        ? "bg-gray-100 dark:bg-gray-800 text-[color:var(--primary-text)] font-semibold"
                        : "text-gray-600 dark:text-gray-400 hover:bg-gray-100/80 dark:hover:bg-gray-800/80 hover:text-gray-900 dark:hover:text-gray-200"}`}
                  >
                    {active && !collapsed && <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[var(--primary-text)] rounded-r-full" />}
                    <Icon size={18} className={active ? "text-[color:var(--primary-text)]" : "text-gray-400 dark:text-gray-500 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors"} />
                    {!collapsed && label}
                    {href === "/admin/whatsapp" && <HelpCountBadge compact={collapsed} />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Credits + Sign out */}
      <div className={`pb-4 ${collapsed ? "px-2" : "px-3"}`}>
        {!collapsed && showCredits && <div className="mb-2"><CreditsBadge /></div>}
        {collapsed ? (
          <SignOutButton iconOnly><LogOut size={18} /></SignOutButton>
        ) : (
          <SignOutButton><LogOut size={18} /> {t.admin.signOut}</SignOutButton>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* ── Mobile: hamburger button (top-left) ── */}
      <button
        className="md:hidden fixed top-4 left-4 z-40 p-2.5 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-200"
        onClick={() => setOpen(true)}
        aria-label={t.admin.openMenu}
      >
        <Menu size={20} />
      </button>

      {/* ── Mobile: backdrop overlay ── */}
      {open && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/40 "
          onClick={() => setOpen(false)}
        />
      )}

      {/* ── Mobile: slide-in drawer ── */}
      <aside
        className={`
          md:hidden fixed top-0 left-0 z-50 h-full w-72 bg-white dark:bg-gray-950 shadow-lg
          transform transition-[transform,visibility] duration-300 ease-in-out
          ${open ? "translate-x-0" : "-translate-x-full invisible"}
        `}
      >
        {mobileSidebarContent}
      </aside>

      {/* ── Desktop: collapsible static sidebar ── */}
      <aside
        className={`hidden md:flex md:flex-col flex-shrink-0 z-10 relative border-r border-white/60 transition-all duration-300 ease-in-out ${collapsed ? "w-16" : "w-64"}`}
      >
        {desktopSidebarContent}
      </aside>
    </>
  );
}
