"use client";
// src/app/admin/pedidos/[id]/OrderStatusSelect.tsx
import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, AlertCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import { notify } from "@/components/ui/feedback/notify";
import { useConfirm } from "@/components/ui/feedback/useConfirm";
import { feedbackErrorText } from "@/components/ui/feedback/feedback-error";

// Changing the status sends no message to anyone (api/orders/[id] PATCH only updates the order, and puts the stock
// back when a pending order is cancelled). Only cancelling asks first; every result is a notice, never a window.
export default function OrderStatusSelect({
  orderId,
  currentStatus,
}: {
  orderId: string;
  currentStatus: string;
}) {
  const { t } = useTranslation();
  const STATUSES = [
    { value: "PENDING", label: t.orderDetail.statusPending },
    { value: "PAID", label: t.orderDetail.statusPaid },
    { value: "SHIPPED", label: t.orderDetail.statusShipped },
    { value: "DELIVERED", label: t.orderDetail.statusDelivered },
    { value: "CANCELLED", label: t.orderDetail.statusCancelled },
  ];
  const [status, setStatus] = useState(currentStatus);
  const [saving, setSaving] = useState(false);
  // Named askFirst: a bare confirm( reads as the browser box (tests/no-native-dialogs-guard.test.ts).
  const { confirm: askFirst, confirmDialog } = useConfirm();
  const router = useRouter();

  // Saves the new status; throws the API's answer when refused, so the caller shows it translated.
  const saveStatus = async (newStatus: string) => {
    const res = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus }),
    });
    if (!res.ok) throw await res.json().catch(() => ({}));
    setStatus(newStatus);
    notify.success(fill(t.orderDetail.updatedMsg, { status: STATUSES.find((s) => s.value === newStatus)?.label ?? newStatus }));
    router.refresh();
  };

  const handleSelect = async (newStatus: string) => {
    if (newStatus === status || saving) return;
    if (newStatus === "CANCELLED") {
      await askFirst({
        title: t.confirmUi.cancelOrderTitle,
        description: t.orderDetail.cancelConfirm,
        confirmLabel: t.confirmUi.cancelOrderAction,
        cancelLabel: t.feedback.back,
        tone: "danger",
        action: () => saveStatus("CANCELLED"),
      });
      return;
    }
    setSaving(true);
    try {
      await saveStatus(newStatus);
    } catch (err) {
      notify.error(feedbackErrorText(t, err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 p-2 bg-gray-50 dark:bg-gray-950 rounded-xl border border-gray-100 dark:border-gray-800">
        <label className="text-xs font-semibold text-gray-400 pl-2">{t.orderDetail.statusLabel}</label>
        <div className="relative flex-1">
          <select
            value={status}
            onChange={(e) => void handleSelect(e.target.value)}
            disabled={saving}
            className="w-full bg-white dark:bg-gray-900 border-none rounded-xl py-2 px-3 text-sm font-semibold text-gray-900 dark:text-white focus:ring-2 focus:ring-primary/20 appearance-none pr-8 cursor-pointer shadow-sm"
          >
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
             {saving ? <RefreshCw size={14} className="animate-spin" /> : <AlertCircle size={14} />}
          </div>
        </div>
      </div>

      {confirmDialog}
    </div>
  );
}
