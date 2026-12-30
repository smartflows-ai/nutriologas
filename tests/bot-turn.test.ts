// One reply per turn: which customer messages the bot answers, when, and with which ids it marks them answered.
import test from "node:test";
import assert from "node:assert/strict";
import {
  QUIET_SECONDS,
  LOCK_SECONDS,
  LOCK_POLL_SECONDS,
  MAX_WAITS,
  decideTurn,
  pendingInput,
  isReplyInput,
  withAnswered,
  MAX_ANSWERED_IDS,
  answerWindowOf,
  beforeCutOff,
  type TurnMessage,
} from "../src/lib/bot-turn";

const at = (s: number) => new Date(Date.UTC(2026, 11, 29, 12, 0, 0) + s * 1000);
const msg = (keyId: string, s: number, extra: Partial<TurnMessage> = {}): TurnMessage => ({
  keyId,
  content: "hola",
  type: "text",
  fromMe: false,
  timestamp: at(s),
  ...extra,
});

test("a reaction, a placeholder or a message from the business is not reply input", () => {
  assert.equal(isReplyInput(msg("a", 0, { type: "reaction", content: "Reacción 👍" })), false);
  assert.equal(isReplyInput(msg("a", 0, { content: "Reacción eliminada" })), false);
  assert.equal(isReplyInput(msg("a", 0, { content: "[Imagen]", type: "image" })), false);
  assert.equal(isReplyInput(msg("a", 0, { fromMe: true })), false);
  assert.equal(isReplyInput(msg("a", 0)), true);
});

test("pending is every unanswered customer text after the last human message, within 15 minutes", () => {
  const messages = [
    msg("old", -3600),
    msg("human", 0, { fromMe: true, content: "Le confirmo" }),
    msg("a", 10),
    msg("b", 11),
    msg("r", 12, { type: "reaction", content: "Reacción 👍" }),
  ];
  const pending = pendingInput(messages, new Set(), at(20));
  assert.deepEqual(pending.map((m) => m.keyId), ["a", "b"]);
});

test("a message already answered is not pending again", () => {
  const messages = [msg("a", 0), msg("b", 2)];
  assert.deepEqual(pendingInput(messages, new Set(["a"]), at(5)).map((m) => m.keyId), ["b"]);
});

test("a message older than 15 minutes is left alone (no late reply days later)", () => {
  const messages = [msg("old", 0)];
  assert.deepEqual(pendingInput(messages, new Set(), at(16 * 60)), []);
});

test("the bot's own replies do not count as human messages", () => {
  const messages = [msg("a", 0), msg("bot", 1, { fromMe: true, content: "Hola", keyId: "bot-1" }), msg("b", 2)];
  assert.deepEqual(pendingInput(messages, new Set(), at(5)).map((m) => m.keyId), ["a", "b"]);
});

test("the newest message waits the quiet window before answering", () => {
  const pending = [msg("a", 0), msg("b", 5)];
  const d = decideTurn({ pending, keyId: "b", now: at(5 + 3), lockedUntil: null, waits: 0 });
  assert.equal(d.action, "wait");
  assert.equal(d.waitSeconds, QUIET_SECONDS - 3);
});

test("after the quiet window the newest run answers with every pending message", () => {
  const pending = [msg("a", 0), msg("b", 5)];
  const d = decideTurn({ pending, keyId: "b", now: at(5 + QUIET_SECONDS), lockedUntil: null, waits: 0 });
  assert.equal(d.action, "answer");
  assert.deepEqual(d.covers, ["a", "b"]);
});

test("a run that is not the newest message skips: the newest run answers", () => {
  const pending = [msg("a", 0), msg("b", 2)];
  const d = decideTurn({ pending, keyId: "a", now: at(2 + QUIET_SECONDS), lockedUntil: null, waits: 0 });
  assert.equal(d.action, "skip");
});

test("while another reply is being sent the run polls every few seconds, not until the lock expires", () => {
  const pending = [msg("c", 20)];
  const d = decideTurn({ pending, keyId: "c", now: at(21), lockedUntil: at(21 + 140), waits: 0 });
  assert.equal(d.action, "wait");
  assert.equal(d.waitSeconds, LOCK_POLL_SECONDS);
});

test("a lock about to expire is waited for only as long as it lasts", () => {
  const pending = [msg("c", 20)];
  const d = decideTurn({ pending, keyId: "c", now: at(21), lockedUntil: at(21 + 1), waits: 0 });
  assert.equal(d.action, "wait");
  assert.equal(d.waitSeconds, 1);
});

test("a run that waited for another reply answers once the lock is freed", () => {
  const pending = [msg("c", 20)];
  const d = decideTurn({ pending, keyId: "c", now: at(30), lockedUntil: null, waits: 5 });
  assert.equal(d.action, "answer");
});

test("nothing pending means nothing to do", () => {
  assert.equal(decideTurn({ pending: [], keyId: "a", now: at(0), lockedUntil: null, waits: 0 }).action, "skip");
});

test("the wait stops after MAX_WAITS: the run skips and the no-reply alert takes over", () => {
  const pending = [msg("a", 0)];
  const d = decideTurn({ pending, keyId: "a", now: at(1), lockedUntil: at(1 + 5), waits: MAX_WAITS });
  assert.equal(d.action, "skip");
});

test("the lock is held for a bounded time so a failure never blocks the chat for good", () => {
  assert.ok(LOCK_SECONDS >= 120 && LOCK_SECONDS <= 180);
});

test("answered ids keep only the most recent ones", () => {
  let ids: string[] = [];
  for (let i = 0; i < MAX_ANSWERED_IDS + 10; i++) ids = withAnswered(ids, [`k${i}`]);
  assert.equal(ids.length, MAX_ANSWERED_IDS);
  assert.equal(ids[ids.length - 1], `k${MAX_ANSWERED_IDS + 9}`);
});

// A file the bot cannot read pauses the chat (bot/media). The texts written before it still get their answer.
const enabled = { botEnabled: true, botPausedReason: null, helpRequestedAt: null };
const filePaused = (s: number) => ({ botEnabled: false, botPausedReason: "unsupported_media", helpRequestedAt: at(s) });

test("with no pause at all the window is open with no cut-off", () => {
  assert.deepEqual(answerWindowOf([enabled]), { open: true, before: null });
});

test("a person's pause closes the window (the bot stays silent, as before)", () => {
  const owner = { botEnabled: false, botPausedReason: "owner_reply", helpRequestedAt: null };
  assert.equal(answerWindowOf([owner]).open, false);
});

test("a pause caused only by a file keeps the window open up to that file", () => {
  const w = answerWindowOf([filePaused(4)]);
  assert.equal(w.open, true);
  assert.equal(w.before?.getTime(), at(4).getTime());
});

test("a file pause with no time of its own closes the window (no guessing)", () => {
  const noTime = { botEnabled: false, botPausedReason: "unsupported_media", helpRequestedAt: null };
  assert.equal(answerWindowOf([noTime]).open, false);
});

test("a file pause together with a person's pause closes the window", () => {
  const owner = { botEnabled: false, botPausedReason: "owner_reply", helpRequestedAt: null };
  assert.equal(answerWindowOf([filePaused(4), owner]).open, false);
});

test("the cut-off keeps the text written before the file and drops the text after it", () => {
  const messages = [msg("before", 0), msg("file", 4, { content: "[Imagen]", type: "image" }), msg("after", 6)];
  const pending = pendingInput(messages, new Set(), at(20));
  const kept = beforeCutOff(pending, answerWindowOf([filePaused(4)]).before);
  assert.deepEqual(kept.map((m) => m.keyId), ["before"]);
});

test("the text before a photo gets exactly one answer, after the quiet window", () => {
  const messages = [msg("text", 0, { content: "mi perrita necesita vacuna" })];
  const pending = beforeCutOff(pendingInput(messages, new Set(), at(8)), answerWindowOf([filePaused(4)]).before);
  const d = decideTurn({ pending, keyId: "text", now: at(8), lockedUntil: null, waits: 0 });
  assert.equal(d.action, "answer");
  assert.deepEqual(d.covers, ["text"]);
});
