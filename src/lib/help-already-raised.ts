// src/lib/help-already-raised.ts
// Ticket #141 (execution 22960): when the SERVER already handed a chat over (booking_limit, unsupported_media, opted_out)
// and that request is still open, a later request_human_help from the model must not change its reason, raise its
// priority or tell the owner a second time. Pure rule: help-handler.ts reads the chats and applies it.
// Ticket #143 (execution 23110): the same happens with a reason the model raises (person_requested): the n8n guard raised
// it, the agent asked again, nothing changed and the answer was a bare raised: false, which the prompt reads as "do not
// promise a person". requestAlreadyOpen / alreadyOpenBody cover that case.
import { isReasonEnabled, pausesBot, type HelpReason } from "@/lib/help-reasons";
import { raiseHelp, type HelpState } from "@/lib/help-state";

export interface HelpStateRow {
  helpReason: string | null;
  /** 0 when nothing is open (the request was handled). */
  helpPriority: number;
}

/** True when any chat of the contact has a request open whose reason only the server raises. */
export function serverReasonOpen(chats: readonly HelpStateRow[], serverReasons: ReadonlySet<string>): boolean {
  return chats.some((chat) => chat.helpPriority > 0 && chat.helpReason !== null && serverReasons.has(chat.helpReason));
}

/** The answer when the model asks again: a person is already told. The message is for the agent. */
export function alreadyRaisedBody() {
  return {
    raised: false as const,
    reason: "already_raised" as const,
    message: "Ya hay una persona avisada para este cliente. No prometas nada mas ni llames de nuevo a request_human_help; responde solo lo que ya se le dijo.",
  };
}

/**
 * True when asking for `reason` changes nothing because an equal or higher priority request is already open.
 * Returns true if the new reason's priority is equal to or lower than the current priority (meaning the
 * new request doesn't escalate the help level). The specific reason doesn't matter: once a person is told
 * at a given priority level, any request at that level or below doesn't trigger new notifications.
 */
export function requestAlreadyOpen(state: HelpState, reason: HelpReason, now: Date): boolean {
  if (!isReasonEnabled(reason) || state.priority <= 0) return false;
  const result = raiseHelp(state, reason, now);
  // The request is "already open" if the priority doesn't increase (new priority <= current priority). Comparing the
  // priority states the rule directly, without relying on the object identity raiseHelp returns.
  return result.state.priority === state.priority;
}

// A hand-off that pauses the bot is its last message: an offer to keep helping would be left unanswered.
const CLOSE_HANDOFF =
  "Quedas en pausa y no vas a contestar mas: termina tu mensaje despues de avisar del seguimiento. No preguntes si hay algo mas, no ofrezcas ayuda mientras tanto ni invites a seguir escribiendote.";

/** The answer to a request that was just handled: the fields n8n reads, plus the closing order when the bot steps aside. */
export function raisedBody<T extends { raised: boolean; paused: boolean; notified: unknown }>(reason: HelpReason, result: T) {
  const { raised, paused, notified } = result;
  return { raised, paused, notified, ...(raised && pausesBot(reason) ? { message: CLOSE_HANDOFF } : {}) };
}

/**
 * The answer when the model asks for help and a person is already told. It is raised: true on purpose: the agent's rule
 * for raised: false is "do not promise a person", and here the team really was told. The message is for the agent.
 */
export function alreadyOpenBody(paused: boolean, reason: HelpReason) {
  const told = "Una persona del equipo ya fue avisada y le dara seguimiento por este chat. Dile al cliente que una persona del equipo le dara seguimiento por este chat; no prometas tiempos ni llames de nuevo a request_human_help.";
  return {
    raised: true as const,
    alreadyOpen: true as const,
    reason: "already_open" as const,
    paused,
    notified: null,
    message: pausesBot(reason) ? `${told} ${CLOSE_HANDOFF}` : told,
  };
}
