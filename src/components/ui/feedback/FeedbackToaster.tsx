"use client";
// src/components/ui/feedback/FeedbackToaster.tsx
// Where floating notices appear: bottom right on every screen, the phone included (D9), at most three at once.
// --feedback-toast-bottom (src/app/globals.css) lifts them above the store's floating WhatsApp button.
// Notices still sent with the library's own toast() (screens not migrated yet) follow the light or dark theme.
import { Toaster } from "sonner";
import { useTheme } from "next-themes";
import { useTranslation } from "@/i18n";
import { TOAST_LAYOUT } from "./feedback-kinds";

const BOTTOM = "var(--feedback-toast-bottom)";

export default function FeedbackToaster() {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();

  return (
    <Toaster
      position={TOAST_LAYOUT.position}
      visibleToasts={TOAST_LAYOUT.visible}
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      containerAriaLabel={t.feedback.notificationsLabel}
      offset={{ bottom: BOTTOM, right: "24px" }}
      mobileOffset={{ bottom: BOTTOM, right: "16px", left: "16px" }}
      style={{ fontFamily: "var(--font-family-base), system-ui, sans-serif" }}
    />
  );
}
