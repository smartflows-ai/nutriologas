// src/app/api/tenants/reminders/route.ts
// GET/PATCH: appointment reminder and confirmation settings of the tenant (ADMIN and STAFF: "whatsapp.settings").
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/permission-guard";
import { apiError } from "@/lib/api-errors";
import { unfilledFields } from "@/lib/reminder-template-rules";
import { firstCustomerTextProblem } from "@/lib/customer-text-validation";
import { parseBusinessHours } from "@/lib/business-hours";
import { getVerticalProfile } from "@/lib/vertical-profile";
import { reminderQuietConflict } from "@/lib/reminder-quiet-hours";
import { DEFAULT_QUIET_END_MIN, DEFAULT_QUIET_START_MIN } from "@/lib/wa-pacing";
import { templateProblem } from "@/lib/reminder-messages";
import { effectiveTiming } from "@/lib/reminders";
import { CONFIRMATION_LEAD_LIMITS, REMINDER_LEAD_LIMITS, resolveTimingSave, timingProblem } from "@/lib/reminder-timing-rules";

const SELECT = {
  remindersEnabled: true,
  reminderLeadMinutes: true,
  confirmationLeadMinutes: true,
  confirmationRequired: true,
  visitReminderEnabled: true,
  confirmationDeadlineMinutes: true,
  reminderTemplate: true,
  confirmationTemplate: true,
  cancellationTemplate: true,
  messageLanguage: true,
  // The WhatsApp assistant's greeting (plan saludo-responsable), edited with the other customer texts.
  greetingTemplate: true,
  // The other texts of "Mensajes personalizados" and the thanks switch (prisma/sql/42-customer-texts).
  deadlineNoticeTemplate: true,
  confirmedTemplate: true,
  movedTemplate: true,
  cancelledTemplate: true,
  completionTemplate: true,
  completionMessageEnabled: true,
  // Release at the deadline and the panel's notices (prisma/sql/42-customer-texts).
  autoReleaseEnabled: true,
  confirmedNoticeEnabled: true,
  movedNoticeEnabled: true,
  cancelledNoticeEnabled: true,
  // Ban prevention: consent-gate mode and quiet hours (feat/whatsapp-ban-prevention).
  messagingPolicyMode: true,
  messagingEnforcedAt: true,
  quietHoursStartMin: true,
  quietHoursEndMin: true,
  ownerName: true,
  hasPhysicalLocation: true,
  address: true,
  // Read to check that no reminder lands inside the quiet hours (QA 2026-11-20); edited in /admin/negocio.
  businessHours: true,
  // Which messages the screen shows: the ones about visits need bookings, [Mascota] needs a pet business.
  vertical: true,
  isBookingEnabled: true,
} as const;

// Fields a text can use that the business must fill in before the text is saved.
const UNFILLED_CODE = { responsable: "template_needs_owner_name", ubicacion: "template_needs_location" } as const;

const templateField = z.string().max(600).nullable().optional();

const reminderSettingsSchema = z.object({
  remindersEnabled: z.boolean().optional(),
  // Minutes in steps of 30: the reminder goes out 30 minutes to 72 hours before the visit.
  reminderLeadMinutes: z.number().int().min(REMINDER_LEAD_LIMITS.min).max(REMINDER_LEAD_LIMITS.max).refine((m) => m % 30 === 0).optional(),
  // The request to confirm goes out 1 hour to 7 days before the visit.
  confirmationLeadMinutes: z.number().int().min(CONFIRMATION_LEAD_LIMITS.min).max(CONFIRMATION_LEAD_LIMITS.max).refine((m) => m % 30 === 0).optional(),
  confirmationRequired: z.boolean().optional(),
  // The reminder before the visit; off, only the request to confirm goes out.
  visitReminderEnabled: z.boolean().optional(),
  // Release 30 minutes to 48 hours before the visit, in steps of 30.
  confirmationDeadlineMinutes: z.number().int().min(30).max(2880).refine((m) => m % 30 === 0).optional(),
  messageLanguage: z.enum(["es", "en"]).optional(),
  reminderTemplate: templateField,
  confirmationTemplate: templateField,
  cancellationTemplate: templateField,
  greetingTemplate: templateField,
  deadlineNoticeTemplate: templateField,
  confirmedTemplate: templateField,
  movedTemplate: templateField,
  cancelledTemplate: templateField,
  completionTemplate: templateField,
  // Sends the thanks message when a visit is marked "Atendida". Off by default.
  completionMessageEnabled: z.boolean().optional(),
  autoReleaseEnabled: z.boolean().optional(),
  confirmedNoticeEnabled: z.boolean().optional(),
  movedNoticeEnabled: z.boolean().optional(),
  cancelledNoticeEnabled: z.boolean().optional(),
  // SHADOW only measures; ENFORCE blocks reminders without consent (src/lib/wa-consent.ts).
  messagingPolicyMode: z.enum(["SHADOW", "ENFORCE"]).optional(),
  // Quiet-hours window, minutes from local midnight. start === end disables it. null = the default (21:00/08:00).
  quietHoursStartMin: z.number().int().min(0).max(1439).nullable().optional(),
  quietHoursEndMin: z.number().int().min(0).max(1439).nullable().optional(),
});

function normalizeTemplate(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === "") return null;
  return value.trim();
}

export async function GET() {
  const access = await requirePermission("whatsapp.settings");
  if (!access.ok) return access.response;

  const tenant = await prisma.tenant.findUnique({ where: { id: access.tenantId }, select: SELECT });
  if (!tenant) return apiError("tenant_not_found", 404);
  // Texts saved before the save-time checks existed: they are not sent as written (the default goes out instead),
  // so the owner is told which ones to rewrite. Only the kind is returned, never the reason.
  const invalidTemplates = (
    [
      ["reminder", tenant.reminderTemplate],
      ["confirmation", tenant.confirmationTemplate],
      ["cancellation", tenant.cancellationTemplate],
      ["greeting", tenant.greetingTemplate],
      ["deadlineNotice", tenant.deadlineNoticeTemplate],
      ["confirmed", tenant.confirmedTemplate],
      ["moved", tenant.movedTemplate],
      ["cancelled", tenant.cancelledTemplate],
      ["completion", tenant.completionTemplate],
    ] as const
  )
    .filter(([kind, text]) => text && templateProblem(text, kind))
    .map(([kind]) => kind);
  const { ownerName, hasPhysicalLocation, address, businessHours, vertical, isBookingEnabled, ...rest } = tenant;
  return NextResponse.json({
    ...rest,
    // The two times as the job uses them, also for a business that never saved the request time.
    ...effectiveTiming(tenant),
    bookingEnabled: Boolean(isBookingEnabled),
    usesPets: getVerticalProfile(vertical, Boolean(isBookingEnabled)).usesPets,
    businessHours: parseBusinessHours(businessHours),
    invalidTemplates,
    ownerName,
    locationReady: Boolean(hasPhysicalLocation && address?.trim()),
  });
}

export async function PATCH(req: Request) {
  const access = await requirePermission("whatsapp.settings");
  if (!access.ok) return access.response;

  const parsed = reminderSettingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return apiError("reminder_settings_invalid", 400);

  const data = {
    ...parsed.data,
    reminderTemplate: normalizeTemplate(parsed.data.reminderTemplate),
    confirmationTemplate: normalizeTemplate(parsed.data.confirmationTemplate),
    cancellationTemplate: normalizeTemplate(parsed.data.cancellationTemplate),
    greetingTemplate: normalizeTemplate(parsed.data.greetingTemplate),
    deadlineNoticeTemplate: normalizeTemplate(parsed.data.deadlineNoticeTemplate),
    confirmedTemplate: normalizeTemplate(parsed.data.confirmedTemplate),
    movedTemplate: normalizeTemplate(parsed.data.movedTemplate),
    cancelledTemplate: normalizeTemplate(parsed.data.cancelledTemplate),
    completionTemplate: normalizeTemplate(parsed.data.completionTemplate),
  };
  const allTexts = [
    data.reminderTemplate, data.confirmationTemplate, data.cancellationTemplate, data.greetingTemplate,
    data.deadlineNoticeTemplate, data.confirmedTemplate, data.movedTemplate, data.cancelledTemplate, data.completionTemplate,
  ];

  // Every rule a text must pass before it can be sent, in one tested module (src/lib/customer-text-validation.ts).
  const problem = firstCustomerTextProblem(data);
  if (problem) return apiError(problem as "template_too_long", 400);
  // A text that uses the owner's name or the location cannot be saved until the business fills that field in.
  const texts = allTexts.filter((t): t is string => Boolean(t));
  if (texts.length) {
    const business = await prisma.tenant.findUnique({ where: { id: access.tenantId }, select: { ownerName: true, hasPhysicalLocation: true, address: true } });
    if (!business) return apiError("tenant_not_found", 404);
    const fields = { ownerName: business.ownerName, hasLocation: Boolean(business.hasPhysicalLocation && business.address?.trim()) };
    for (const text of texts) {
      const missing = unfilledFields(text, fields)[0];
      if (missing) return apiError(UNFILLED_CODE[missing] as "template_needs_owner_name", 400);
    }
  }

  // The two send times, checked together with what is stored (src/lib/reminder-timing-rules.ts) and against the quiet
  // hours (QA 2026-11-20, src/lib/reminder-quiet-hours.ts). The card runs the same rules and does not save; this is the
  // server's copy. It runs only when this save touches the timing, so a save of texts is never blocked.
  const touchesTimes =
    data.reminderLeadMinutes !== undefined ||
    data.confirmationLeadMinutes !== undefined ||
    data.confirmationRequired !== undefined ||
    data.visitReminderEnabled !== undefined;
  const checksWindow = touchesTimes || data.confirmationDeadlineMinutes !== undefined || data.autoReleaseEnabled === true;
  const touchesTiming =
    touchesTimes || data.remindersEnabled !== undefined || data.quietHoursStartMin !== undefined || data.quietHoursEndMin !== undefined;
  // Turning the reminders back on stores the moment (prisma/sql/43): deadlines that passed while they were off are not released.
  let resumedAt: Date | undefined;
  let timesToStore: ReturnType<typeof resolveTimingSave>["write"] = {};
  if (checksWindow || touchesTiming) {
    const current = await prisma.tenant.findUnique({
      where: { id: access.tenantId },
      select: {
        remindersEnabled: true, reminderLeadMinutes: true, confirmationLeadMinutes: true, confirmationRequired: true,
        confirmationDeadlineMinutes: true, autoReleaseEnabled: true, visitReminderEnabled: true, quietHoursStartMin: true, quietHoursEndMin: true,
        businessHours: true,
      },
    });
    if (!current) return apiError("tenant_not_found", 404);
    const { next, write } = resolveTimingSave(current, data);
    timesToStore = write;
    const problem = checksWindow ? timingProblem(next) : null;
    if (problem === "order") return apiError("reminder_order_invalid", 400);
    if (problem === "window") return apiError("reminder_window_invalid", 400);
    if (data.remindersEnabled === true && !current.remindersEnabled) resumedAt = new Date();
    const quietStart = (data.quietHoursStartMin !== undefined ? data.quietHoursStartMin : current.quietHoursStartMin) ?? DEFAULT_QUIET_START_MIN;
    const quietEnd = (data.quietHoursEndMin !== undefined ? data.quietHoursEndMin : current.quietHoursEndMin) ?? DEFAULT_QUIET_END_MIN;
    const leads = [
      ...(next.visitReminderEnabled === false ? [] : [next.reminderLeadMinutes]),
      ...(next.confirmationRequired ? [next.confirmationLeadMinutes] : []),
    ];
    if (touchesTiming) {
      const enabled = data.remindersEnabled ?? current.remindersEnabled;
      if (enabled && leads.some((lead) => reminderQuietConflict(parseBusinessHours(current.businessHours), lead, quietStart, quietEnd))) {
        return apiError("reminder_in_quiet_hours", 400);
      }
    }
  }

  // Turning ENFORCE on stamps the cutover: visits created before now are grandfathered (keep today's behavior).
  let enforcedAt: Date | undefined;
  if (data.messagingPolicyMode === "ENFORCE") {
    const current = await prisma.tenant.findUnique({ where: { id: access.tenantId }, select: { messagingPolicyMode: true } });
    if (current && current.messagingPolicyMode !== "ENFORCE") enforcedAt = new Date();
  }

  const updated = await prisma.tenant.update({
    where: { id: access.tenantId },
    data: { ...data, ...timesToStore, ...(enforcedAt ? { messagingEnforcedAt: enforcedAt } : {}), ...(resumedAt ? { remindersResumedAt: resumedAt } : {}) },
    select: SELECT,
  });
  const { businessHours: savedHours, vertical: _vertical, isBookingEnabled: _booking, ...saved } = updated;
  return NextResponse.json({ ...saved, ...effectiveTiming(saved), businessHours: parseBusinessHours(savedHours) });
}
