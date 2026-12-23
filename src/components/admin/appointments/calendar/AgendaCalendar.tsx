"use client";
// src/components/admin/appointments/calendar/AgendaCalendar.tsx
// Ticket #225: /admin/citas as a calendar (month, week, day), built on FullCalendar v6 with its MIT plugins only
// (no Premium: no resource, timeline, scrollgrid or adaptive plugin, no license key). The rows, the counts and the
// filters are the list's own (GET /api/appointments with from/to): what the calendar shows is what the numbers count.
// Time zone: FullCalendar runs in "UTC" and is given the business's wall clock (src/lib/agenda-wall-time.ts), so a
// visit sits at the business's hour whatever the browser's zone is.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin, { type DateClickArg, type EventResizeDoneArg } from "@fullcalendar/interaction";
import type { DatesSetArg, DateSpanApi, EventClickArg, EventContentArg, EventDropArg, EventInput, MoreLinkContentArg } from "@fullcalendar/core";
import esLocale from "@fullcalendar/core/locales/es";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { fill } from "@/lib/utils";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { isMovableLook, lookOf, type AgendaLook } from "@/lib/agenda-event-look";
import { dragChangeOf, type DragKind } from "@/lib/agenda-drag";
import { calendarBusinessHours, durationMinutesOf, instantOfWall, rangeOfView, wallDateKeyOf, wallEndOf, wallOf, wallTimeOf } from "@/lib/agenda-wall-time";
import type { AgendaRange } from "@/lib/agenda-range";
import { isCalendarEvent } from "@/lib/agenda-calendar-rows";
import type { AppointmentItem } from "../types";
import { useAgendaRange } from "./useAgendaRange";
import CalendarEventBlock from "./CalendarEventBlock";
import CalendarLegend from "./CalendarLegend";
import { AgendaColorsProvider, useAgendaColors } from "../AgendaColors";
import VisitSheet from "./VisitSheet";
import SlotPickCard from "./SlotPickCard";
import DragConfirm, { type PendingDrag } from "./DragConfirm";
import { PICK_MARK_MINUTES, slotPickFacts, type SlotPick } from "@/lib/agenda-slot-pick";
import { addClinicDays } from "@/lib/clinic-time";

export type CalendarViewName = "dayGridMonth" | "timeGridWeek" | "timeGridDay";

/** Touch: a long press picks a visit up, so a plain swipe always scrolls the calendar. */
const LONG_PRESS_MS = 400;
const DEFAULT_SCROLL_TIME = "08:00:00";
/** The id of the mark painted on a tapped spot (never a visit's id). */
const PICK_MARK_ID = "agenda-pick-mark";
/** Month view: visits listed per day before "+N más". */
const MONTH_EVENTS_PER_DAY = 3;
/** Visits side by side at one time before "+N" (owner check with 5 at once, 2026-12-20): week columns are narrow. */
const WEEK_EVENTS_SIDE_BY_SIDE = 2;
const DAY_EVENTS_SIDE_BY_SIDE = 4;
// FullCalendar compares most options by identity: each one below is created once, so a render of this component
// (a refresh, a page change) never hands it a "new" option while a visit is being dragged.
const PLUGINS = [dayGridPlugin, timeGridPlugin, interactionPlugin];
const SLOT_LABEL_FORMAT = { hour: "numeric", minute: "2-digit", omitZeroMinute: true, meridiem: "short" } as const;
const EVENT_TIME_FORMAT = { hour: "numeric", minute: "2-digit", meridiem: "short" } as const;
const MONTH_HEADER_FORMAT = { weekday: "short" } as const;
const DAY_HEADER_FORMAT = { weekday: "short", day: "numeric" } as const;
const VIEW_OPTIONS = {
  timeGridWeek: { eventMaxStack: WEEK_EVENTS_SIDE_BY_SIDE },
  timeGridDay: { eventMaxStack: DAY_EVENTS_SIDE_BY_SIDE },
};

interface Props {
  readonly view: CalendarViewName;
  /** The page's status chip and search box. */
  readonly status: string;
  readonly q: string;
  /** Bumped by the page after any save. */
  readonly refreshKey: number;
  /** A page panel or dialog is open: the automatic refresh waits. */
  readonly paused: boolean;
  /** The rows and counts of the visible range, for the KPI cards, the chips and the page's dialogs. */
  readonly onData: (data: { counts: Record<string, number>; items: AppointmentItem[] }) => void;
  /** Present when the person may book: tapping an empty time opens "Nueva cita" there. */
  readonly onCreateAt?: (slot: { day: string; time: string }) => void;
  /** The list's card for one row, with its actions, shown in the detail panel. */
  readonly renderVisit: (row: AppointmentItem) => ReactNode;
  /** The date the calendar opens on (YYYY-MM-DD): kept by the page, so a trip through Lista comes back to it. */
  readonly initialDate?: string;
  /** The calendar moved (a day number opens that day, prev, next): the page keeps the view and the date. */
  readonly onNavigate: (view: CalendarViewName, date: string) => void;
  /** "appointments.reschedule": active visits of the app can be dragged to another time and stretched. */
  readonly canMove: boolean;
  /** "appointments.overbook": a refused drop can be saved anyway. */
  readonly canOverbook: boolean;
  /** A drag or a stretch was saved: the page says so and reads again. */
  readonly onMoved: (calendarSynced: boolean, note?: "calendar_changed") => void;
  /** A drop the calendar refuses before asking (a past time, a length out of range). */
  readonly onDragRefused: (message: string) => void;
}

function earliestOpening(blocks: { startTime: string }[]): string {
  const first = blocks.map((b) => b.startTime).sort()[0];
  return first ? `${first}:00` : DEFAULT_SCROLL_TIME;
}

export default function AgendaCalendar({ view, status, q, refreshKey, paused, onData, onCreateAt, renderVisit, initialDate, onNavigate, canMove, canOverbook, onMoved, onDragRefused }: Props) {
  const { t, lang } = useTranslation();
  const zone = useBusinessTimeZone();
  const calendarRef = useRef<FullCalendar>(null);
  const [range, setRange] = useState<AgendaRange | null>(null);
  const [title, setTitle] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // A tapped empty spot, marked on the grid and confirmed in a card before "Nueva cita" opens (owner, 2026-12-20).
  const [pick, setPick] = useState<{
    readonly at: SlotPick;
    readonly anchor: { left: number; right: number; y: number } | null;
  } | null>(null);
  // A drag or a stretch in progress, or its question open: the events on screen are held as they were when it began,
  // so neither a refresh nor a save elsewhere moves the visit under the pointer (arch, #225 part 3).
  const [held, setHeld] = useState<EventInput[] | null>(null);
  const [pending, setPending] = useState<PendingDrag | null>(null);
  const pendingRef = useRef<PendingDrag | null>(null);
  pendingRef.current = pending;
  const revertRef = useRef<(() => void) | null>(null);
  // After a save the visit stays where it was dropped until the new answer arrives (no jump back and forth).
  const releaseAfterRead = useRef(false);
  // The page's colors (its last list answer) until this calendar's own answer arrives.
  const outerColors = useAgendaColors();
  const { data, loading, failed } = useAgendaRange({
    range,
    status,
    q,
    refreshKey,
    paused: paused || openId !== null || pick !== null || held !== null,
  });

  useEffect(() => {
    if (data) onData({ counts: data.counts, items: data.items });
  }, [data, onData]);

  // A page panel (edit, delete, notes, new visit) takes the screen: the detail panel steps aside.
  useEffect(() => {
    if (!paused) return;
    setOpenId(null);
    setPick(null);
  }, [paused]);

  // The page's view switch drives the calendar.
  useEffect(() => {
    const api = calendarRef.current?.getApi();
    if (api && api.view.type !== view) api.changeView(view);
  }, [view]);

  // Keyed by content: a refresh with the same hours keeps the same array, so the grid is not rebuilt mid-drag.
  const hoursKey = JSON.stringify(data?.hours ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hours = useMemo(() => (data?.hours ? calendarBusinessHours(data.hours) : []), [hoursKey]);
  // The page's callbacks change on every page render; the calendar keeps stable handlers that read the latest ones,
  // because a handler handed to FullCalendar in the middle of a drag loses the drop (found with a refresh mid-drag).
  const onMovedRef = useRef(onMoved);
  onMovedRef.current = onMoved;
  const onDragRefusedRef = useRef(onDragRefused);
  onDragRefusedRef.current = onDragRefused;
  const shownEventsRef = useRef<EventInput[]>([]);
  const onCreateAtRef = useRef(onCreateAt);
  onCreateAtRef.current = onCreateAt;

  useEffect(() => {
    if (!loading && releaseAfterRead.current) {
      releaseAfterRead.current = false;
      setHeld(null);
    }
  }, [loading]);

  // The detail panel closes when its row leaves the answer (a filter no longer lists it), so the refresh comes back.
  useEffect(() => {
    if (openId && data && !data.items.some((row) => row.id === openId)) setOpenId(null);
  }, [data, openId]);

  // The calendar reads scrollTime only when it mounts, before the hours arrive: scroll once when they do.
  const scrolledToOpening = useRef(false);
  useEffect(() => {
    if (scrolledToOpening.current || !data?.hours) return;
    scrolledToOpening.current = true;
    // After the calendar has laid the new hours out; called at once it can land before the grid exists.
    const timer = window.setTimeout(() => calendarRef.current?.getApi().scrollToTime(earliestOpening(hours)), 0);
    return () => window.clearTimeout(timer);
  }, [data?.hours, hours]);

  const events = useMemo<EventInput[]>(
    () =>
      (data?.items ?? []).map((row) => {
        const look = lookOf(row);
        const common = {
          id: row.id,
          // The block paints itself (CalendarEventBlock); the calendar's own fill stays out of the way.
          backgroundColor: "transparent",
          borderColor: "transparent",
          textColor: "inherit",
          classNames: ["agenda-event"],
          // Only an active visit of the app that has not started yet; never a calendar event or an all-day row.
          editable: canMove && isMovableLook(look) && !row.allDay && new Date(row.appointmentDate).getTime() > Date.now(),
          extendedProps: { row, look },
        };
        if (row.allDay) return { ...common, allDay: true, start: row.allDay.start, end: row.allDay.endExclusive };
        return {
          ...common,
          start: wallOf(row.appointmentDate, zone),
          end: wallEndOf(row.appointmentDate, row.durationMinutes, zone),
        };
      }),
    [data?.items, zone, canMove],
  );
  // The tapped spot, painted behind the visits until the card closes.
  const shownEvents = useMemo<EventInput[]>(() => {
    if (!pick) return events;
    const { day, time } = pick.at;
    const mark: EventInput =
      time === null
        ? { id: PICK_MARK_ID, allDay: true, start: day, end: addClinicDays(day, 1) }
        : { id: PICK_MARK_ID, start: `${day}T${time}:00`, end: wallEndOf(new Date(`${day}T${time}:00Z`).toISOString(), PICK_MARK_MINUTES, "UTC") };
    return [...events, { ...mark, display: "background", classNames: ["agenda-pick"] }];
  }, [events, pick]);
  shownEventsRef.current = shownEvents;

  const onDatesSet = useCallback(
    (arg: DatesSetArg) => {
      const next = rangeOfView(arg.start, arg.end);
      setRange((current) => (current && current.from === next.from && current.to === next.to ? current : next));
      setTitle(arg.view.title);
      onNavigate(arg.view.type as CalendarViewName, wallDateKeyOf(arg.view.currentStart));
    },
    [onNavigate],
  );

  // A tap marks the spot and opens the card; "Nueva cita" opens only from the card. In month view the card also
  // offers that day in "Día"; elsewhere, without permission to book, a tap does nothing.
  const onDateClick = useCallback(
    (arg: DateClickArg) => {
      const month = arg.view.type === "dayGridMonth";
      if (!onCreateAtRef.current && !month) return;
      const at: SlotPick = { day: wallDateKeyOf(arg.date), time: arg.allDay ? null : wallTimeOf(arg.date) };
      const wide = window.matchMedia("(min-width: 640px)").matches;
      const column = arg.dayEl.getBoundingClientRect();
      setPick({ at, anchor: wide ? { left: column.left, right: column.right, y: arg.jsEvent.clientY } : null });
    },
    [],
  );

  // ── Drag and stretch (part 3) ──────────────────────────────────────────────
  const holdEvents = useCallback(() => setHeld((current) => current ?? shownEventsRef.current), []);
  // A drag that ends where it began (or a refused spot) never reaches eventDrop: let the events go.
  const onDragStop = useCallback(() => {
    window.setTimeout(() => {
      if (!pendingRef.current) setHeld(null);
    }, 0);
  }, []);

  const askAbout = useCallback(
    (kind: DragKind, row: AppointmentItem, start: Date, end: Date | null, revert: () => void) => {
      const before = { start: new Date(row.appointmentDate).toISOString(), minutes: row.durationMinutes };
      const after = { start: new Date(instantOfWall(start, zone)).toISOString(), minutes: end ? durationMinutesOf(start, end) : row.durationMinutes };
      const change = dragChangeOf(kind, before, after, new Date());
      if (!change.ok) {
        revert();
        setHeld(null);
        if (change.error !== "no_change") onDragRefusedRef.current(t.apiErrors[change.error]);
        return;
      }
      revertRef.current = revert;
      const look = lookOf(row);
      setPending({
        kind,
        visitId: row.id,
        name: row.customerName ?? "",
        before,
        after,
        body: change.body,
        notices: row.dragNotices,
        wasAsked: look === "confirmed" || look === "waiting",
      });
    },
    [zone, t],
  );

  const onEventDrop = useCallback(
    (arg: EventDropArg) => {
      if (!arg.event.start) return arg.revert();
      askAbout("move", arg.event.extendedProps.row as AppointmentItem, arg.event.start, null, arg.revert);
    },
    [askAbout],
  );

  const onEventResize = useCallback(
    (arg: EventResizeDoneArg) => {
      if (!arg.event.start || !arg.event.end) return arg.revert();
      askAbout("resize", arg.event.extendedProps.row as AppointmentItem, arg.event.start, arg.event.end, arg.revert);
    },
    [askAbout],
  );

  // A visit is never dropped on the all-day row (it has a time).
  const allowDrop = useCallback((span: DateSpanApi) => !span.allDay, []);

  const cancelDrag = () => {
    revertRef.current?.();
    revertRef.current = null;
    setPending(null);
    setHeld(null);
  };

  const savedDrag = (calendarSynced: boolean, note?: "calendar_changed") => {
    revertRef.current = null;
    setPending(null);
    releaseAfterRead.current = true;
    onMovedRef.current(calendarSynced, note);
  };

  const wallNow = useCallback(() => wallOf(new Date(), zone), [zone]);

  // A day number opens that day with its hours ("Día"); FullCalendar's own choice is a flat day list.
  const openDay = useCallback((date: Date) => calendarRef.current?.getApi().changeView("timeGridDay", date), []);

  const renderMoreLink = useCallback(
    (arg: MoreLinkContentArg) => (
      <>
        {/* On a phone the month cell is narrow: "+3" there, "+3 más" from sm up. */}
        <span className="sm:hidden">+{arg.num}</span>
        <span className="hidden sm:inline">{fill(t.agenda.calendarView.moreLink, { count: String(arg.num) })}</span>
      </>
    ),
    [t],
  );

  const onEventClick = useCallback((arg: EventClickArg) => {
    arg.jsEvent.preventDefault();
    setOpenId(arg.event.id);
  }, []);

  const renderEvent = useCallback(
    (arg: EventContentArg) =>
      arg.event.id === PICK_MARK_ID ? null : (
      <CalendarEventBlock
        row={arg.event.extendedProps.row as AppointmentItem}
        look={arg.event.extendedProps.look as AgendaLook}
        timeText={arg.event.allDay ? "" : arg.timeText}
        compact={arg.view.type === "dayGridMonth" || arg.event.allDay}
        showWord={arg.view.type === "timeGridDay"}
      />
    ),
    [],
  );

  const api = () => calendarRef.current?.getApi();
  // The month grows with its weeks instead of squeezing them into the screen (owner, 2026-12-20: "muy junto").
  const isMonth = view === "dayGridMonth";
  const openRow = openId ? data?.items.find((row) => row.id === openId) ?? null : null;
  const shown = data?.items.length ?? 0;
  const toolbarButton =
    "inline-flex min-h-11 sm:min-h-9 items-center justify-center rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors";

  return (
    // The blocks, the legend and the visit panel read the colors of this answer (plan colores-cita-espejo, part C).
    <AgendaColorsProvider value={data?.colors ?? outerColors}>
    <div className="space-y-3">
      {/* Toolbar: today, previous, next and the period on screen. */}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => api()?.today()} className={toolbarButton}>
          {t.agenda.calendarView.today}
        </button>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => api()?.prev()} aria-label={t.agenda.calendarView.prev} title={t.agenda.calendarView.prev} className={`${toolbarButton} w-11 sm:w-9 px-0`}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => api()?.next()} aria-label={t.agenda.calendarView.next} title={t.agenda.calendarView.next} className={`${toolbarButton} w-11 sm:w-9 px-0`}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <h2 className="text-base font-semibold text-gray-900 dark:text-white" aria-live="polite">
          {title.charAt(0).toUpperCase() + title.slice(1)}
        </h2>
        {loading && <Loader2 size={16} className="animate-spin text-primary" aria-label={t.agenda.calendarView.loading} />}
      </div>

      {failed && (
        <p role="alert" className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-200">
          {t.agenda.calendarView.loadError}
        </p>
      )}
      {data?.truncated && (
        <p className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-200">
          {fill(t.agenda.calendarView.truncated, { count: String(shown) })}
        </p>
      )}
      {data && !loading && shown === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t.agenda.calendarView.emptyPeriod}</p>
      )}

      <div className={`agenda-calendar rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-2 sm:p-3 ${isMonth ? "" : "h-[72vh] min-h-[560px]"}`}>
        <FullCalendar
          ref={calendarRef}
          plugins={PLUGINS}
          initialView={view}
          initialDate={initialDate}
          headerToolbar={false}
          navLinks
          navLinkDayClick={openDay}
          showNonCurrentDates={false}
          fixedWeekCount={false}
          views={VIEW_OPTIONS}
          height={isMonth ? "auto" : "100%"}
          timeZone="UTC"
          now={wallNow}
          locale={lang === "es" ? esLocale : undefined}
          nowIndicator
          slotLabelFormat={SLOT_LABEL_FORMAT}
          eventTimeFormat={EVENT_TIME_FORMAT}
          eventMinHeight={20}
          displayEventEnd={false}
          dayHeaderFormat={view === "dayGridMonth" ? MONTH_HEADER_FORMAT : DAY_HEADER_FORMAT}
          businessHours={hours.length > 0 ? hours : false}
          scrollTime={earliestOpening(hours)}
          allDayText={t.agenda.calendarView.allDay}
          moreLinkContent={renderMoreLink}
          dayMaxEvents={MONTH_EVENTS_PER_DAY}
          slotEventOverlap={false}
          eventDisplay="block"
          events={held ?? shownEvents}
          eventAllow={allowDrop}
          eventDragStart={holdEvents}
          eventResizeStart={holdEvents}
          eventDragStop={onDragStop}
          eventResizeStop={onDragStop}
          eventDrop={onEventDrop}
          eventResize={onEventResize}
          eventContent={renderEvent}
          eventClick={onEventClick}
          dateClick={onDateClick}
          datesSet={onDatesSet}
          longPressDelay={LONG_PRESS_MS}
          eventLongPressDelay={LONG_PRESS_MS}
          selectLongPressDelay={LONG_PRESS_MS}
        />
      </div>

      <CalendarLegend />

      {pick && (
        <SlotPickCard
          pick={pick.at}
          facts={slotPickFacts(pick.at, data?.hours ?? null, new Date(), zone, Boolean(onCreateAt))}
          anchor={pick.anchor}
          locale={lang === "en" ? "en-US" : "es-MX"}
          onClose={() => setPick(null)}
          onCreate={() => {
            onCreateAt?.({ day: pick.at.day, time: pick.at.time ?? "" });
            setPick(null);
          }}
          onOpenDay={
            pick.at.time === null
              ? () => {
                  api()?.changeView("timeGridDay", pick.at.day);
                  setPick(null);
                }
              : undefined
          }
        />
      )}

      {pending && (
        <DragConfirm
          pending={pending}
          zone={zone}
          locale={lang === "en" ? "en-US" : "es-MX"}
          canOverbook={canOverbook}
          onCancel={cancelDrag}
          onSaved={savedDrag}
        />
      )}

      {openRow && (
        <VisitSheet
          title={isCalendarEvent(openRow) ? t.agenda.calendarView.detailEventTitle : t.agenda.calendarView.detailTitle}
          onClose={() => setOpenId(null)}
        >
          {renderVisit(openRow)}
        </VisitSheet>
      )}
    </div>
    </AgendaColorsProvider>
  );
}
