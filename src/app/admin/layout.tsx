// src/app/admin/layout.tsx
import AdminSidebar from "@/components/admin/AdminSidebar";
import AssignmentToaster from "@/components/admin/whatsapp/AssignmentToaster";
import SessionWatch from "@/components/admin/SessionWatch";
import TrialBanner from "@/components/admin/TrialBanner";
import WhatsAppPauseBanner from "@/components/admin/WhatsAppPauseBanner";
import TrialExpiredGate from "@/components/admin/TrialExpiredGate";
import { TenantMetaProvider } from "@/components/admin/TenantMeta";
import { BusinessTimeZoneProvider } from "@/components/shared/BusinessTimeZone";
import { usableTimeZone } from "@/lib/tenant-time-zone";
import { prisma } from "@/lib/db";
import { requireCrmSession } from "@/lib/permission-guard";
import { ADMIN_ROLE } from "@/lib/permissions";
import { getTrialDaysLeft, isTenantOnTrial, isSubscriptionBlocked } from "@/lib/trial";
import { themeColorVars } from "@/lib/theme-vars";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Only checks the account may enter the CRM (active, no pending password change, CRM role): a layout does
  // not receive the path. Sections are gated by src/middleware.ts, by each server page (requireAdminPage)
  // and, for data, by each API route.
  const session = await requireCrmSession();

  const tenantId = session.user.tenantId;
  const role = session.user.role;
  // Billing (credits, subscription) is ADMIN only; STAFF is told to talk to the business owner instead.
  const canManageBilling = role === ADMIN_ROLE;
  const tenant = await prisma.tenant.findUnique({ 
    where: { id: tenantId }, 
    include: { theme: true, connectedApps: true, subscription: true } 
  });
  const theme = tenant?.theme;
  const sub   = tenant?.subscription;

  // ── Trial/billing state ──────────────────────────────────────
  const showTrialBanner = sub && isTenantOnTrial(sub.status, sub.trialEndsAt);
  const trialDaysLeft   = sub ? getTrialDaysLeft(sub.trialEndsAt) : 0;
  const showExpiredGate = sub && isSubscriptionBlocked(sub.status, sub.trialEndsAt);

  const pColor  = (theme as any)?.primaryColor  || "#16a34a";
  const sColor  = (theme as any)?.secondaryColor || "#15803d";
  const aColor  = (theme as any)?.accentColor    || "#4ade80";
  const fFamily = (theme as any)?.fontFamily     || "Inter, sans-serif";

  const dynamicStyles = `
    :root {
      ${Object.entries(themeColorVars({ primaryColor: pColor, secondaryColor: sColor, accentColor: aColor }))
        .map(([key, value]) => `${key}: ${value};`)
        .join("\n      ")}
      --font-family-base: ${fFamily};
    }
    body {
      font-family: var(--font-family-base), system-ui, sans-serif;
    }
  `;

  return (
    <TenantMetaProvider value={{ vertical: tenant?.vertical ?? "ECOMMERCE", isBookingEnabled: tenant?.isBookingEnabled ?? true, serviceModes: tenant?.serviceModes ?? "IN_PERSON", role }}>
    <BusinessTimeZoneProvider timeZone={usableTimeZone(tenant?.timeZone)}>
    {/* The frame never scrolls (#255 hotfix): it is the containing block of absolute boxes no page positioned (a hidden
        sr-only input used to grow the document and a jump to an anchor scrolled the window), and it clips with
        overflow: clip, which no anchor or scrollIntoView can scroll; overflow-hidden stays for browsers without clip. */}
    <div
      className="relative flex flex-col h-screen bg-slate-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 overflow-hidden supports-[overflow:clip]:overflow-clip supports-[height:100dvh]:has-[[data-admin-fill]]:h-[100dvh]"
      style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
    >
      <style dangerouslySetInnerHTML={{ __html: dynamicStyles }} />
      {/* Re-checks the account on every section change (the layout itself only runs on a full load) */}
      <SessionWatch />

      {/* Trial expired gate — full-screen blocking overlay */}
      {showExpiredGate && <TrialExpiredGate status={sub!.status} canManageBilling={canManageBilling} />}

      {/* Trial countdown banner */}
      {showTrialBanner && !showExpiredGate && <TrialBanner daysLeft={trialDaysLeft} canManageBilling={canManageBilling} />}
      {!showExpiredGate && <WhatsAppPauseBanner />}

      {/* min-h-0: a clipped box is not a scroll container, so without it the row grows to the page and <main> stops scrolling */}
      <div className="flex flex-1 min-h-0 overflow-hidden supports-[overflow:clip]:overflow-clip">
        <AdminSidebar 
          userName={session.user?.name ?? session.user?.email}
          role={role}
          tenantName={tenant?.name ?? ""}
          isAssistantEnabled={tenant?.isAssistantEnabled ?? false}
          isTriageEnabled={tenant?.isTriageEnabled ?? false}
          isBookingEnabled={tenant?.isBookingEnabled ?? true}
          vertical={tenant?.vertical ?? "ECOMMERCE"}
          plan={sub?.plan ?? "STARTER"}
          connectedApps={tenant?.connectedApps.map(a => a.provider) ?? []}
          enabledTools={tenant?.enabledTools ?? []}
        />

        {/* Once per screen: the notice of a chat the owner put in charge of this person (any admin page) */}
        <AssignmentToaster />

        {/* Main content — pt-16 on mobile to clear the hamburger button */}
        <main className="flex-1 overflow-y-auto w-full">
          {/* A page that puts data-admin-fill (the assistant) takes the full height, with the phone's real height on
              the frame, so its text box stays in view under any banner. */}
          {/* Every page keeps this cap. A page that puts data-admin-wide (the WhatsApp page, #250) leaves it with CSS alone;
              while a phone has a chat open (data-chat-open) the chat uses the whole screen. */}
          <div className="max-w-6xl mx-auto px-4 pt-16 pb-8 md:px-6 md:pt-8 has-[[data-admin-wide]]:max-w-none has-[[data-admin-wide]]:h-full has-[[data-admin-wide]]:px-2 has-[[data-admin-wide]]:pt-2 has-[[data-admin-wide]]:pb-2 md:has-[[data-admin-wide]]:px-4 md:has-[[data-admin-wide]]:pt-3 md:has-[[data-admin-wide]]:pb-4 max-md:has-[[data-chat-open]]:p-0 has-[[data-admin-fill]]:h-full has-[[data-admin-fill]]:pb-3 md:has-[[data-admin-fill]]:pb-4">
            {children}
          </div>
        </main>
      </div>
    </div>
    </BusinessTimeZoneProvider>
    </TenantMetaProvider>
  );
}
