// Regression #198: Google returns calendar events in pages. The agenda read only the first page (100 events), so a
// busy month lost every event after it with no error. These tests inject the HTTP call: no network, no database.
import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchEventPages,
  listGoogleCalendarEvents,
  GOOGLE_EVENTS_PAGE_SIZE,
  type CalendarFetch,
} from "../src/lib/google-event-pages";

const TIME_MIN = "2026-12-01T06:00:00.000Z";
const TIME_MAX = "2027-01-01T06:00:00.000Z";

interface FakeReply {
  status?: number;
  body: unknown;
}

// A fetch that answers by URL: a function picks the reply for each call, and every call is recorded.
function fakeFetch(reply: (url: URL) => FakeReply): { fetch: CalendarFetch; calls: URL[]; headers: Record<string, string>[] } {
  const calls: URL[] = [];
  const headers: Record<string, string>[] = [];
  const fetch: CalendarFetch = async (url, init) => {
    const parsed = new URL(url);
    calls.push(parsed);
    headers.push(init.headers);
    const { status = 200, body } = reply(parsed);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    };
  };
  return { fetch, calls, headers };
}

const events = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, start: { dateTime: TIME_MIN } }));

// Pages keyed by the pageToken the caller sends ("" = first page).
function pagedCalendar(pages: Record<string, { items: unknown[]; nextPageToken?: string }>) {
  return (url: URL): FakeReply => {
    const page = pages[url.searchParams.get("pageToken") ?? ""];
    return page ? { body: page } : { status: 400, body: { error: "unknown token" } };
  };
}

test("two pages: every event comes back, in order", async () => {
  const { fetch, calls } = fakeFetch(
    pagedCalendar({
      "": { items: events("a", 3), nextPageToken: "t2" },
      t2: { items: events("b", 2) },
    })
  );

  const result = await fetchEventPages({ fetch, accessToken: "tok", calendarId: "primary", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.deepEqual(result.items.map((e: any) => e.id), ["a0", "a1", "a2", "b0", "b1"]);
  assert.equal(result.truncated, false);
  assert.equal(result.failure, null);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].searchParams.get("pageToken"), "t2");
});

test("every page keeps the same query: range, single events, order and page size", async () => {
  const { fetch, calls, headers } = fakeFetch(
    pagedCalendar({ "": { items: events("a", 1), nextPageToken: "t2" }, t2: { items: [] } })
  );

  await fetchEventPages({ fetch, accessToken: "tok", calendarId: "dr@example.com", timeMin: TIME_MIN, timeMax: TIME_MAX });

  for (const url of calls) {
    assert.equal(url.pathname, "/calendar/v3/calendars/dr%40example.com/events");
    assert.equal(url.searchParams.get("timeMin"), TIME_MIN);
    assert.equal(url.searchParams.get("timeMax"), TIME_MAX);
    assert.equal(url.searchParams.get("singleEvents"), "true");
    assert.equal(url.searchParams.get("orderBy"), "startTime");
    assert.equal(url.searchParams.get("maxResults"), String(GOOGLE_EVENTS_PAGE_SIZE));
  }
  assert.deepEqual(headers[0], { Authorization: "Bearer tok" });
});

test("a calendar that never stops paging is cut at the cap and says so", async () => {
  let n = 0;
  const { fetch, calls } = fakeFetch(() => ({ body: { items: events(`p${n}-`, 1), nextPageToken: `t${++n}` } }));

  const result = await fetchEventPages({
    fetch,
    accessToken: "tok",
    calendarId: "primary",
    timeMin: TIME_MIN,
    timeMax: TIME_MAX,
    maxPages: 3,
  });

  assert.equal(calls.length, 3);
  assert.equal(result.items.length, 3);
  assert.equal(result.truncated, true);
  assert.equal(result.failure, null);
});

test("first page refused: no events and the failure is reported", async () => {
  const { fetch } = fakeFetch(() => ({ status: 401, body: { error: "invalid" } }));

  const result = await fetchEventPages({ fetch, accessToken: "tok", calendarId: "primary", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.deepEqual(result.items, []);
  assert.equal(result.failure?.status, 401);
});

test("a later page fails: the events already read are kept and the failure is reported", async () => {
  const { fetch } = fakeFetch(pagedCalendar({ "": { items: events("a", 2), nextPageToken: "gone" } }));

  const result = await fetchEventPages({ fetch, accessToken: "tok", calendarId: "primary", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.deepEqual(result.items.map((e: any) => e.id), ["a0", "a1"]);
  assert.equal(result.failure?.status, 400);
});

test("all calendars: each calendar is paged and its events carry the calendar id", async () => {
  const { fetch } = fakeFetch((url) => {
    if (url.pathname.endsWith("/users/me/calendarList")) {
      return { body: { items: [{ id: "dr@example.com", primary: true }, { id: "holidays" }] } };
    }
    const cal = decodeURIComponent(url.pathname.split("/")[4]);
    if (cal === "dr@example.com") {
      return pagedCalendar({ "": { items: events("d", 100), nextPageToken: "t2" }, t2: { items: events("e", 47) } })(url);
    }
    return { body: { items: events("h", 1) } };
  });

  const result = await listGoogleCalendarEvents({ fetch, accessToken: "tok", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.equal(result.items.length, 148);
  assert.equal(result.primaryCalEmail, "dr@example.com");
  assert.equal(result.truncated, false);
  assert.equal(result.items.filter((e: any) => e._calendarId === "dr@example.com").length, 147);
  assert.equal(result.items.filter((e: any) => e._calendarId === "holidays").length, 1);
});

test("all calendars: no calendar list falls back to the primary calendar", async () => {
  const { fetch, calls } = fakeFetch((url) =>
    url.pathname.endsWith("/users/me/calendarList") ? { status: 403, body: {} } : { body: { items: events("p", 2) } }
  );

  const result = await listGoogleCalendarEvents({ fetch, accessToken: "tok", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.equal(result.items.length, 2);
  assert.equal(result.primaryCalEmail, "");
  assert.ok(calls.some((u) => u.pathname === "/calendar/v3/calendars/primary/events"));
});

test("all calendars: one calendar failing does not hide the others", async () => {
  const { fetch } = fakeFetch((url) => {
    if (url.pathname.endsWith("/users/me/calendarList")) return { body: { items: [{ id: "a", primary: true }, { id: "b" }] } };
    return url.pathname.includes("/calendars/b/") ? { status: 500, body: {} } : { body: { items: events("a", 2) } };
  });

  const result = await listGoogleCalendarEvents({ fetch, accessToken: "tok", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.deepEqual(result.items.map((e: any) => e.id), ["a0", "a1"]);
});

test("all calendars: a network error on one calendar does not hide the others", async () => {
  const fetch: CalendarFetch = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/users/me/calendarList")) {
      return { ok: true, status: 200, json: async () => ({ items: [{ id: "a" }, { id: "b" }] }), text: async () => "" };
    }
    if (parsed.pathname.includes("/calendars/b/")) throw new Error("socket hang up");
    return { ok: true, status: 200, json: async () => ({ items: events("a", 1) }), text: async () => "" };
  };

  const result = await listGoogleCalendarEvents({ fetch, accessToken: "tok", timeMin: TIME_MIN, timeMax: TIME_MAX });

  assert.deepEqual(result.items.map((e: any) => e.id), ["a0"]);
});
