// tests/google-event-pages-wiring.test.ts
// Ticket #198: the agenda (list and calendar view) and the bot's busy times must read Google through the paged reader,
// never one page of events. Reads the source (no network).
// Run with: npx tsx --test tests/google-event-pages-wiring.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.join(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const READERS = [
  { file: "src/lib/external-calendar.ts", reader: "listGoogleCalendarEvents" },
  { file: "src/app/api/calendar/events/route.ts", reader: "listGoogleCalendarEvents" },
  { file: "src/lib/google-calendar.ts", reader: "fetchEventPages" },
];

for (const { file, reader } of READERS) {
  test(`${file} reads Google events through ${reader}`, () => {
    const source = read(file);
    assert.match(source, new RegExp(`import \\{[^}]*\\b${reader}\\b[^}]*\\} from "(@/lib|\\.)/google-event-pages"`));
    assert.match(source, new RegExp(`await ${reader}\\(`));
  });

  test(`${file} no longer asks Google for a single page of events`, () => {
    const source = read(file);
    // A list of events is the only Google call that sends these; creating or updating an event does not.
    assert.doesNotMatch(source, /maxResults/);
    assert.doesNotMatch(source, /singleEvents/);
  });
}
