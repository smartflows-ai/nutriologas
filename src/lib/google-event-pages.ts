// src/lib/google-event-pages.ts
// Reads Google Calendar events across every result page (ticket #198). Google answers a list of events in pages and
// gives a nextPageToken while more remain; reading only the first page silently dropped the rest of a busy month.
// Read only: nothing here writes to a calendar. The HTTP call is injected so the rules are tested without a network.

const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

/** Events per request. Google allows up to 2500; 250 keeps each reply small. */
export const GOOGLE_EVENTS_PAGE_SIZE = 250;
/** Safety cap per calendar and range: 40 pages of 250 = 10,000 events. Reaching it is reported, never silent. */
export const GOOGLE_EVENTS_MAX_PAGES = 40;

export interface CalendarReply {
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}

export type CalendarFetch = (url: string, init: { headers: Record<string, string> }) => Promise<CalendarReply>;

export interface EventPagesResult {
  items: any[];
  /** True when the page cap stopped the read while Google still had more pages. */
  truncated: boolean;
  /** The refused page, if any. Pages read before it are kept in `items`. */
  failure: { status: number; body: string } | null;
}

interface PageQuery {
  fetch: CalendarFetch;
  accessToken: string;
  calendarId: string;
  timeMin: string;
  timeMax: string;
  maxPages?: number;
}

function eventsUrl(query: PageQuery, pageToken: string | null): string {
  const params = new URLSearchParams({
    timeMin: query.timeMin,
    timeMax: query.timeMax,
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: String(GOOGLE_EVENTS_PAGE_SIZE),
    ...(pageToken ? { pageToken } : {}),
  });
  return `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(query.calendarId)}/events?${params.toString()}`;
}

async function readBody(reply: CalendarReply): Promise<string> {
  try {
    return await reply.text();
  } catch {
    return "";
  }
}

/** Every event of one calendar in the range, following nextPageToken up to the cap. Network errors are thrown. */
export async function fetchEventPages(query: PageQuery): Promise<EventPagesResult> {
  const maxPages = query.maxPages ?? GOOGLE_EVENTS_MAX_PAGES;
  const headers = { Authorization: `Bearer ${query.accessToken}` };
  let items: any[] = [];
  let pageToken: string | null = null;

  for (let page = 0; page < maxPages; page++) {
    const reply = await query.fetch(eventsUrl(query, pageToken), { headers });
    if (!reply.ok) {
      return { items, truncated: false, failure: { status: reply.status, body: await readBody(reply) } };
    }
    const data = await reply.json();
    items = [...items, ...(Array.isArray(data?.items) ? data.items : [])];
    pageToken = typeof data?.nextPageToken === "string" && data.nextPageToken ? data.nextPageToken : null;
    if (!pageToken) return { items, truncated: false, failure: null };
  }
  return { items, truncated: true, failure: null };
}

export interface AllCalendarsResult {
  /** Events of every calendar of the account, each tagged with `_calendarId`. */
  items: any[];
  /** Id of the account's primary calendar (its email), or "" when the calendar list could not be read. */
  primaryCalEmail: string;
  truncated: boolean;
}

async function calendarIdsOf(fetch: CalendarFetch, accessToken: string): Promise<{ ids: string[]; primary: string }> {
  const fallback = { ids: ["primary"], primary: "" };
  try {
    const reply = await fetch(`${GOOGLE_CALENDAR_API}/users/me/calendarList`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!reply.ok) return fallback;
    const list: any[] = (await reply.json())?.items ?? [];
    if (list.length === 0) return fallback;
    return { ids: list.map((c) => c.id), primary: list.find((c) => c.primary === true)?.id ?? "" };
  } catch {
    return fallback;
  }
}

/**
 * Every event of every calendar of the account in the range (the agenda counts all of them). A calendar that fails
 * is left out and logged; the others still show.
 */
export async function listGoogleCalendarEvents(query: Omit<PageQuery, "calendarId">): Promise<AllCalendarsResult> {
  const { ids, primary } = await calendarIdsOf(query.fetch, query.accessToken);

  const perCalendar = await Promise.all(
    ids.map(async (calendarId) => {
      try {
        const result = await fetchEventPages({ ...query, calendarId });
        if (result.failure) {
          console.warn(`[google-event-pages] A calendar page was refused (status ${result.failure.status}).`);
        }
        return { ...result, items: result.items.map((item) => ({ ...item, _calendarId: calendarId })) };
      } catch (error) {
        console.warn("[google-event-pages] Could not read a calendar:", error);
        return { items: [], truncated: false, failure: null };
      }
    })
  );

  return {
    items: perCalendar.flatMap((r) => r.items),
    primaryCalEmail: primary,
    truncated: perCalendar.some((r) => r.truncated),
  };
}
