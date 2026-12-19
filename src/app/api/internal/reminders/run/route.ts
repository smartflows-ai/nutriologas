// src/app/api/internal/reminders/run/route.ts
// POST: Sends due appointment reminders and releases visits nobody confirmed.
// Called every 15 min by the reminders workflow. No LLM. Body { dryRun?: boolean } lists the work without acting.
// The per-visit rules live in src/lib/reminder-run.ts; this route only loads the visits and wires the real I/O.
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { isInternalKeyValid } from "@/lib/bot";
import { loadReminderVisits, realReminderDeps } from "@/lib/reminder-data";
import { syncCalendarDelete } from "@/lib/calendar-sync";
import { getAppToken } from "@/lib/connected-apps";
import { getCalendarEvent } from "@/lib/google-calendar";
import { runStuckEventSweep, type SweepDeps } from "@/lib/calendar-cancel-sweeper";
import { NOT_IMPORTED } from "@/lib/calendar-import-rule";
import { reminderRunStatus, runReminderBatch } from "@/lib/reminder-run";
import { runClockFrom, runMediaPurge } from "@/lib/wa-media-purge";
import { mediaPurgeDeps } from "@/lib/wa-media-data";
import { serverMediaOrigin } from "@/lib/wa-media-origin";
import { realWebhookDeps, reconcileWebhooks } from "@/lib/wa-webhook-rev";
import { detectUnanswered, escalateDueChats, remindAssignees } from "@/lib/help-requests";
import { realAssignmentDeps, realEscalationDeps, realHelpDeps, realUnansweredSource } from "@/lib/help-data";
import { runHeldDrain } from "@/lib/messaging/drain";

const STUCK_CALENDAR_BATCH = 20;

/** The real calls of the stuck-event retry (rules and locks in calendar-cancel-sweeper.ts). */
const sweepDeps: SweepDeps = {
  connections: () =>
    prisma.connectedApp.findMany({
      where: { provider: { in: ["GOOGLE", "MICROSOFT"] } },
      select: { tenantId: true, provider: true, connectedAt: true, metadata: true },
    }),
  stuckVisits: (excludeTenants, since) =>
    prisma.appointment.findMany({
      where: {
        status: "CANCELLED",
        externalEventId: { not: null },
        deletedAt: null,
        updatedAt: { gte: since },
        ...(excludeTenants.length > 0 ? { tenantId: { notIn: [...excludeTenants] } } : {}),
        // An imported visit is never retried: its hour is already free (owner, 2026-12-19).
        ...NOT_IMPORTED,
      },
      select: { id: true, tenantId: true, externalProvider: true, externalEventId: true, bookingChannel: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: STUCK_CALENDAR_BATCH,
    }),
  googleToken: (tenantId) => getAppToken(tenantId, "GOOGLE"),
  readEvent: getCalendarEvent,
  deleteNative: (visit) => syncCalendarDelete(visit.tenantId, visit),
  clearLink: async (visit) => {
    await prisma.appointment.updateMany({
      where: { id: visit.id, tenantId: visit.tenantId, deletedAt: null },
      data: { externalProvider: null, externalEventId: null },
    });
  },
};

/** Retry: cancelled visits whose calendar event was not removed yet. The link is cleared only once the event is gone. */
function removeStuckCalendarEvents(): Promise<{ removed: number; errors: string[] }> {
  return runStuckEventSweep(sweepDeps, new Date());
}

/**
 * Chats that need a person: tell the owner when an assistant did not take a chat in time, and flag customers who
 * wait without an answer. Runs on the same 15-minute clock as the reminders, so the precision is the same. A failure
 * here never changes the reminder run's answer (n8n reads its status code).
 */
async function runHelpChecks(now: Date) {
  try {
    const unanswered = await detectUnanswered(realHelpDeps, realUnansweredSource, now);
    const assignments = await remindAssignees(realAssignmentDeps, now);
    const escalation = await escalateDueChats(realEscalationDeps, now);
    return { unanswered, assignments, escalation };
  } catch (error: unknown) {
    console.error("[reminders/run] help checks failed", error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * WhatsApp files (#182): first the webhook without the file on every connected line not yet marked (#154, #213, one
 * short call per line, only once), then destroy the copies that are due and retry the files still to fetch, all with
 * the run's own clock (the workflow node gives up after 60 s). Its own error block: a failure here never changes the
 * reminder run's answer, and a failure of the webhooks never stops the files.
 */
async function runMediaChecks(now: Date, startedAt: number) {
  try {
    const webhooks = await reconcileWebhooks(realWebhookDeps(), runClockFrom(startedAt)).catch((error: unknown) => {
      console.error("[reminders/run] webhook checks failed", error instanceof Error ? error.name : "error");
      return null;
    });
    const files = await runMediaPurge(mediaPurgeDeps(serverMediaOrigin()), now, runClockFrom(startedAt));
    return { ...files, webhooks };
  } catch (error: unknown) {
    console.error("[reminders/run] media checks failed", error instanceof Error ? error.name : "error");
    return null;
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  if (!isInternalKeyValid(req)) return Response.json({ error: "No autorizado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const dryRun = body?.dryRun === true;
  const now = new Date();

  const visits = await loadReminderVisits(now);
  const batch = await runReminderBatch(visits, now, realReminderDeps, { dryRun });

  for (const f of batch.failures) {
    console.error("[reminders/run] failure", JSON.stringify(f));
  }

  const calendar = dryRun ? { removed: 0, errors: [] } : await removeStuckCalendarEvents();
  if (calendar.errors.length > 0) console.error("[reminders/run] calendar cleanup errors", calendar.errors);

  const help = dryRun ? null : await runHelpChecks(now);
  // Ban prevention: messages held for quiet hours whose window has opened (never in a dry run).
  const held = dryRun ? null : await runHeldDrain(now);
  const media = dryRun ? null : await runMediaChecks(now, startedAt);

  const status = reminderRunStatus(batch, dryRun);
  return Response.json(
    {
      success: status === 200,
      checked: visits.length,
      dryRun,
      calendarRemoved: calendar.removed,
      help,
      held,
      media,
      ...batch,
    },
    { status },
  );
}
