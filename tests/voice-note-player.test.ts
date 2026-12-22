// tests/voice-note-player.test.ts
// Ticket #250, rule 5: the voice note player. The time and bar maths are pure (no browser); the player is checked by
// reading its source, as the other screen pieces are.
// Run with: npx tsx --test tests/voice-note-player.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clockOf, timeLabelOf, fractionOf, secondsAtFraction } from "../src/components/admin/whatsapp/media/voice-time";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

test("a clock shows minutes and two-digit seconds", () => {
  assert.equal(clockOf(0), "0:00");
  assert.equal(clockOf(12), "0:12");
  assert.equal(clockOf(45.9), "0:45", "seconds are cut, never rounded up, so the clock never runs ahead of the sound");
  assert.equal(clockOf(60), "1:00");
  assert.equal(clockOf(605), "10:05");
});

test("a clock past an hour keeps counting minutes", () => {
  assert.equal(clockOf(3600), "60:00");
  assert.equal(clockOf(3725), "62:05");
});

test("an unusable time reads as zero: not a number, infinite or negative", () => {
  assert.equal(clockOf(Number.NaN), "0:00");
  assert.equal(clockOf(Number.POSITIVE_INFINITY), "0:00", "some recordings report an infinite length until they end");
  assert.equal(clockOf(-3), "0:00");
});

test("the label shows position and length, and only the position while the length is unknown", () => {
  assert.equal(timeLabelOf(12, 45), "0:12 / 0:45");
  assert.equal(timeLabelOf(0, 45), "0:00 / 0:45");
  assert.equal(timeLabelOf(7, Number.NaN), "0:07");
  assert.equal(timeLabelOf(7, Number.POSITIVE_INFINITY), "0:07");
  assert.equal(timeLabelOf(7, 0), "0:07", "a zero length is not a length");
});

test("the bar fraction stays between 0 and 1", () => {
  assert.equal(fractionOf(0, 45), 0);
  assert.equal(fractionOf(22.5, 45), 0.5);
  assert.equal(fractionOf(45, 45), 1);
  assert.equal(fractionOf(60, 45), 1, "a position past the end is the end");
  assert.equal(fractionOf(-1, 45), 0);
  assert.equal(fractionOf(10, Number.NaN), 0, "with no known length the bar rests at the start");
  assert.equal(fractionOf(10, 0), 0);
});

test("moving the bar gives a second inside the recording", () => {
  assert.equal(secondsAtFraction(0.5, 45), 22.5);
  assert.equal(secondsAtFraction(0, 45), 0);
  assert.equal(secondsAtFraction(1, 45), 45);
  assert.equal(secondsAtFraction(2, 45), 45);
  assert.equal(secondsAtFraction(-1, 45), 0);
  assert.equal(secondsAtFraction(0.5, Number.NaN), 0, "nothing to seek in while the length is unknown");
});

test("the media bubble plays audio through the voice note player and still uses useAppliedSrc (#182)", () => {
  const bubble = read("src/components/admin/whatsapp/media/MediaBubble.tsx");
  assert.match(bubble, /import \{ VoiceNote \} from "\.\/VoiceNote"/);
  assert.match(bubble, /mode === "audio"/);
  assert.doesNotMatch(bubble, /<audio controls/, "the browser's own player is gone");
  // The link still comes from useAppliedSrc: a renewal never cuts what is playing.
  assert.match(bubble, /useAppliedSrc\(mode, latest, reload\)/);
});

test("the voice note player: labelled play button, a movable bar, the time, and 44px targets", () => {
  const src = read("src/components/admin/whatsapp/media/VoiceNote.tsx");
  assert.match(src, /aria-label=\{playing \? texts\.voicePause : texts\.voicePlay\}/);
  assert.match(src, /type="range"/);
  assert.match(src, /aria-label=\{texts\.voicePosition\}/);
  assert.match(src, /min-h-11 min-w-11/);
  assert.match(src, /timeLabelOf\(position, duration\)/);
  // The element keeps the events useAppliedSrc needs, so the link is swapped only when nothing is playing.
  for (const handler of ["onPlay", "onPause", "onEnded", "onError"]) {
    assert.match(src, new RegExp(`${handler}=`), `${handler} reaches the element`);
  }
  // No fixed colors and no shadow.
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""); // ticket numbers like #182 look like hex
  assert.doesNotMatch(code, /#[0-9a-fA-F]{3,8}\b|\bshadow\b/);
});

test("the voice note texts exist in the types and in both dictionaries", () => {
  const types = read("src/i18n/types.ts");
  const es = read("src/i18n/es.ts");
  const en = read("src/i18n/en.ts");
  for (const key of ["voicePlay", "voicePause", "voicePosition"]) {
    assert.match(types, new RegExp(`${key}: string`), `${key} in types`);
    assert.match(es, new RegExp(`${key}: "`), `${key} in es`);
    assert.match(en, new RegExp(`${key}: "`), `${key} in en`);
  }
});
