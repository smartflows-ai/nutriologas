"use client";
// src/app/admin/citas/page.tsx
// Centralized Agenda & Scheduling Hub: one unified view with all appointments
// (native CRM bookings, WhatsApp reservations, and Google / Outlook Calendar events combined)
import { useState, useEffect, useRef, Suspense, useMemo, useCallback } from "react";
import dynamic from "next/dynamic";
import { Calendar as CalendarIcon, CalendarArrowDown, Clock, Search, RefreshCw, CheckCircle2, Plus, Settings2 } from "lucide-react";
import { localeFor, fill } from "@/lib/utils";
import { useTranslation } from "@/i18n";
import { useCalendarAccount } from "@/hooks/useCalendarAccount";
import { translateApiError } from "@/i18n/validation";
import Pagination from "@/components/admin/Pagination";
import VisitNoteDialog from "@/components/admin/VisitNoteDialog";
import ConfirmModal from "@/components/shared/ConfirmModal";
import { useCan, useCanOpen, useTenantMeta } from "@/components/admin/TenantMeta";
import AppointmentCard, { type VisitViewProps } from "@/components/admin/appointments/AppointmentCard";
import VisitDetail from "@/components/admin/appointments/calendar/VisitDetail";
import CancelVisitConfirm from "@/components/admin/appointments/CancelVisitConfirm";
import MismatchFix, { startText } from "@/components/admin/appointments/MismatchFix";
import RecreateEvent from "@/components/admin/appointments/RecreateEvent";
import { nativeFixEventOf } from "@/lib/native-mismatch-fix";
import { recreateEventOffered } from "@/lib/recreate-event-offer";
import AppointmentFormPanel from "@/components/admin/appointments/AppointmentFormPanel";
import { AlternativesPicker } from "@/components/admin/appointments/SlotGrid";
import type { FormTarget } from "@/components/admin/appointments/useAppointmentForm";
import type { AppointmentItem, FreeSlot, VisitStatus } from "@/components/admin/appointments/types";
import { IN_CALENDAR } from "@/lib/agenda-calendar-rows";
import { clinicDateKeyOf } from "@/lib/clinic-time";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { importLinkOf } from "@/lib/import-focus";
import FilterChip from "@/components/ui/FilterChip";
import { toast } from "sonner";
import Link from "next/link";
import { calendarNoticeOf } from "@/lib/calendar-import-move";
import AgendaViewSwitch, { type AgendaViewName } from "@/components/admin/appointments/calendar/AgendaViewSwitch";
import { AgendaColorsProvider } from "@/components/admin/appointments/AgendaColors";
import { BRAND_ONLY, parseAgendaColors, type AgendaColors } from "@/lib/agenda-state-color";

// The calendar view (#225) loads only in the browser and only when chosen: FullCalendar measures the page.
const AgendaCalendar = dynamic(() => import("@/components/admin/appointments/calendar/AgendaCalendar"), { ssr: false });
// Phones open on the day view; larger screens on the week (owner, #225).
const PHONE_QUERY = "(max-width: 639px)";

/** Mini-calendar for interactive date navigation */
function MiniCalendar({
  viewYear,
  viewMonth,
  onMonthChange,
  appointmentDays,
  selectedDate,
  onSelectDate,
}: {
  viewYear: number;
  viewMonth: number;
  onMonthChange: (year: number, month: number) => void;
  appointmentDays: string[];
  selectedDate: string;
  onSelectDate: (d: string) => void;
}) {
  const { t, lang } = useTranslation();
  const locale = localeFor(lang);
  const zone = useBusinessTimeZone();

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();

  // Days of the viewed month that have appointments (YYYY-MM-DD, from the server)
  const appointmentDates = useMemo(() => new Set(appointmentDays), [appointmentDays]);

  const monthName = new Date(viewYear, viewMonth, 1).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });

  // Single-letter weekday headers in the active locale, starting on Sunday
  const weekdayLabels = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(locale, { weekday: "narrow" })
  );

  const prevMonth = () =>
    viewMonth === 0 ? onMonthChange(viewYear - 1, 11) : onMonthChange(viewYear, viewMonth - 1);
  const nextMonth = () =>
    viewMonth === 11 ? onMonthChange(viewYear + 1, 0) : onMonthChange(viewYear, viewMonth + 1);

  const cells: (number | null)[] = [
    ...Array.from({ length: firstDayOfWeek }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 p-5 shadow-sm select-none">
      {/* Month nav */}
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={prevMonth}
          className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"
          title={t.agenda.prevMonth}
          aria-label={t.agenda.prevMonth}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <span className="text-xs font-semibold text-gray-800 dark:text-gray-100 capitalize">{monthName}</span>
        <button
          onClick={nextMonth}
          className="p-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 transition-colors"
          title={t.agenda.nextMonth}
          aria-label={t.agenda.nextMonth}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M9 18l6-6-6-6"/></svg>
        </button>
      </div>

      {/* Weekday headers */}
      <div className="grid grid-cols-7 text-center mb-2">
        {weekdayLabels.map((d, i) => (
          <span key={i} className="text-xs font-semibold text-gray-400 ">
            {d}
          </span>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-1 text-center">
        {cells.map((day, idx) => {
          if (!day) return <span key={idx} />;
          const dateKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const isSelected = selectedDate === dateKey;
          const hasAppt = appointmentDates.has(dateKey);
          const isToday = dateKey === todayDateKey(zone);

          return (
            <button
              key={idx}
              onClick={() => onSelectDate(isSelected ? "" : dateKey)}
              className={`relative h-8 w-8 mx-auto rounded-xl flex flex-col items-center justify-center text-xs font-medium transition-all ${
                isSelected
                  ? "bg-primary text-[color:var(--on-primary)] font-semibold ring-2 ring-primary ring-offset-2 dark:ring-offset-gray-900"
                  : isToday
                  ? "border border-primary text-primary font-semibold"
                  : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
              }`}
            >
              <span>{day}</span>
              {hasAppt && (
                <span
                  className={`absolute bottom-1 w-1 h-1 rounded-full ${
                    isSelected ? "bg-white" : "bg-primary"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Clear selection shortcut */}
      {selectedDate && (
        <button
          onClick={() => onSelectDate("")}
          className="mt-3 w-full py-1.5 text-center text-[11px] font-semibold text-primary hover:underline"
        >
          {t.agenda.showAll}
        </button>
      )}
    </div>
  );
}

// Today on the business calendar (its own time zone), as YYYY-MM-DD: the same day the bot and the reminders use,
// whatever timezone the browser is in.
function todayDateKey(zone: string): string {
  return clinicDateKeyOf(new Date(), zone);
}

function CitasContent() {
  const { t, lang } = useTranslation();
  // Clinical notes are ADMIN only (src/lib/permissions.ts); the API also leaves them out for STAFF.
  const canNotes = useCan("appointments.notes");
  // The App Store (connect a calendar, integrations) is ADMIN only.
  const canOpenApps = useCanOpen("/admin/apps");
  const locale = localeFor(lang);
  // Agenda state. The server filters and paginates; the page only keeps the query and the last response.
  const PAGE_SIZE = 20;
  const [items, setItems] = useState<AppointmentItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  // The business's colors of the states, from the list's last answer (plan colores-cita-espejo, part C).
  const [agendaColors, setAgendaColors] = useState<AgendaColors>(BRAND_ONLY);
  const [appointmentDays, setAppointmentDays] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const zone = useBusinessTimeZone();
  const [viewYear, setViewYear] = useState(() => Number(todayDateKey(zone).slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(todayDateKey(zone).slice(5, 7)) - 1);
  const [activeTab, setActiveTab] = useState<string>("ALL");
  // The page opens on today's appointments; the date chips above the list switch between today, a chosen day and all dates.
  const [selectedDate, setSelectedDate] = useState<string>(() => todayDateKey(zone));
  const todayKey = todayDateKey(zone);
  const [searchTerm, setSearchTerm] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  // Which status is being saved, so the pressed button shows a spinner (QA 2026-11-20: Cancel looked frozen).
  const [updatingStatus, setUpdatingStatus] = useState<VisitStatus | null>(null);
  const [editingNotesId, setEditingNotesId] = useState<string | null>(null);
  const [hasCalendarIntegration, setHasCalendarIntegration] = useState(false);
  const calendarAccount = useCalendarAccount();

  // Ticket #103: the owner and staff create, edit, delete and restore visits here (src/lib/permissions.ts).
  const canBook = useCan("appointments.book");
  const canEdit = useCan("appointments.reschedule");
  const canDelete = useCan("appointments.delete");
  const canOverbook = useCan("appointments.overbook");
  const canImport = useCan("appointments.import");
  const [importAvailable, setImportAvailable] = useState(false);
  const { isBookingEnabled } = useTenantMeta();
  const [formTarget, setFormTarget] = useState<FormTarget | null>(null);
  const [deleting, setDeleting] = useState<AppointmentItem | null>(null);
  // "¿Cancelar la cita?" (#225, owner 2026-12-20): cancelling asks first, in the list and in the calendar's panel.
  const [cancelAsk, setCancelAsk] = useState<AppointmentItem | null>(null);
  const [restoring, setRestoring] = useState<{ visit: AppointmentItem; alternatives: FreeSlot[] } | null>(null);
  const refresh = () => setRefreshKey((k) => k + 1);
  // #225: month, week and day show the calendar; "list" is the cards below the mini calendar, as before.
  const [agendaView, setAgendaView] = useState<AgendaViewName>("timeGridWeek");
  const [calendarItems, setCalendarItems] = useState<AppointmentItem[]>([]);
  // The date the calendar shows, kept here so a trip through Lista comes back to it (#225).
  const [calendarDate, setCalendarDate] = useState<string | undefined>(undefined);
  const onCalendarNavigate = useCallback((view: AgendaViewName, date: string) => {
    setAgendaView((current) => (current === view ? current : view));
    setCalendarDate(date);
  }, []);
  const isList = agendaView === "list";
  useEffect(() => {
    if (window.matchMedia(PHONE_QUERY).matches) setAgendaView("timeGridDay");
  }, []);
  const onCalendarData = useCallback((data: { counts: Record<string, number>; items: AppointmentItem[] }) => {
    setCounts(data.counts);
    setCalendarItems(data.items);
  }, []);

  // Escape closes the free-times dialog, like the other dialogs of the panel.
  useEffect(() => {
    if (!restoring) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRestoring(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [restoring]);

  // Ticket #201: "Import from your calendar" shows only where the import is on for this business.
  useEffect(() => {
    if (!canImport) return;
    fetch("/api/admin/import/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { available: false }))
      .then((d) => setImportAvailable(d?.available === true))
      .catch(() => setImportAvailable(false));
  }, [canImport]);

  // Check if an external calendar is connected
  useEffect(() => {
    const now = new Date().toISOString();
    fetch(`/api/calendar/events?start=${now}&end=${now}`)
      .then((r) => r.json())
      .then((d) => setHasCalendarIntegration(!!d.hasExternalCalendar))
      .catch(() => {});
  }, []);

  // Set when the last load was triggered by an update (refreshKey), not by a filter change.
  const lastRefreshKey = useRef(refreshKey);

  // Loads the viewed month with the current filters. Stale responses are ignored. The calendar view reads its own range.
  useEffect(() => {
    if (!isList) return;
    let ignore = false;
    // An update only refreshes the list: keep the rows on screen instead of showing the full loader.
    const isUpdateRefresh = lastRefreshKey.current !== refreshKey;
    lastRefreshKey.current = refreshKey;
    const params = new URLSearchParams({
      month: `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`,
      status: activeTab,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (selectedDate) params.set("day", selectedDate);
    if (searchTerm.trim()) params.set("q", searchTerm.trim());

    if (!isUpdateRefresh) setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/appointments?${params.toString()}`);
        const data = await res.json();
        if (ignore || !data || !Array.isArray(data.items)) return;
        setItems(data.items);
        setTotal(data.total ?? 0);
        setCounts(data.counts ?? {});
        setAppointmentDays(data.days ?? []);
        setAgendaColors(parseAgendaColors(data.agendaColors));
      } catch (e) {
        console.error("Error fetching appointments:", e);
      } finally {
        if (!ignore) setLoading(false);
      }
    }, 250);

    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [viewYear, viewMonth, activeTab, selectedDate, searchTerm, page, refreshKey, isList]);

  // Any filter change starts again from the first page
  const changeMonth = (year: number, month: number) => {
    setViewYear(year);
    setViewMonth(month);
    setPage(1);
  };
  const changeDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    setPage(1);
  };
  const changeTab = (tabId: string) => {
    setActiveTab(tabId);
    setPage(1);
  };
  const changeSearch = (value: string) => {
    setSearchTerm(value);
    setPage(1);
  };

  const updateStatus = async (id: string, newStatus: string) => {
    setUpdatingId(id);
    setUpdatingStatus(newStatus as VisitStatus);
    try {
      const res = await fetch(`/api/appointments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        const data = await res.json();
        setRefreshKey((k) => k + 1);
        if (data.calendarSynced === false) toast.warning(t.agenda.toastCalendarNotUpdated);
        if (newStatus === "CONFIRMED") {
          if (data.whatsappSent) {
            toast.success(t.agenda.toastConfirmedWa);
          } else if (data.whatsappReason) {
            toast.info(fill(t.agenda.toastConfirmedWaReason, { reason: data.whatsappReason }));
          } else {
            toast.success(t.agenda.toastConfirmed);
          }
        } else if (newStatus === "COMPLETED") {
          toast.success(t.agenda.toastCompleted);
        } else if (newStatus === "CANCELLED") {
          toast.error(t.agenda.toastCancelled);
        } else if (newStatus === "NO_SHOW") {
          toast.warning(t.agenda.toastNoShow);
        }
      } else {
        const d = await res.json();
        toast.error(translateApiError(t, d.error) || t.agenda.toastUpdateError);
      }
    } catch {
      toast.error(t.agenda.toastUpdateErrorNet);
    } finally {
      setUpdatingId(null);
      setUpdatingStatus(null);
    }
  };

  const requestConfirmation = async (id: string) => {
    setUpdatingId(id);
    try {
      const res = await fetch(`/api/appointments/${id}/request-confirmation`, { method: "POST" });
      if (res.ok) {
        setRefreshKey((k) => k + 1);
        // The team is told what the patient was told: with a deadline the visit is released, without one it is not.
        const { releaseAt } = await res.json().catch(() => ({}));
        toast.success(
          releaseAt
            ? fill(t.agenda.toastRequestedRelease, { time: startText(releaseAt, zone, locale) })
            : t.agenda.toastRequested,
        );
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(translateApiError(t, d.error) || t.agenda.toastUpdateError);
      }
    } catch {
      toast.error(t.agenda.toastUpdateErrorNet);
    } finally {
      setUpdatingId(null);
    }
  };

  // Soft delete: the visit leaves the agenda and frees its time; it stays in "Eliminadas" with who and when.
  const deleteVisit = async () => {
    const visit = deleting;
    if (!visit) return;
    setUpdatingId(visit.id);
    try {
      const res = await fetch(`/api/appointments/${visit.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(t.agenda.toastDeleted);
        refresh();
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(translateApiError(t, d.error) || t.agenda.toastUpdateError);
      }
    } catch {
      toast.error(t.agenda.toastUpdateErrorNet);
    } finally {
      setUpdatingId(null);
      setDeleting(null);
    }
  };

  // Restore before the visit's time, never on top of another visit; a taken slot offers the nearest free times.
  const restoreVisit = async (visit: AppointmentItem, slot?: FreeSlot) => {
    setUpdatingId(visit.id);
    try {
      const res = await fetch(`/api/appointments/${visit.id}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(slot ? { appointmentDate: slot.iso } : {}),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(t.agenda.toastRestored);
        if (d.calendarSynced === false) toast.warning(t.agenda.toastCalendarNotUpdated);
        setRestoring(null);
        refresh();
      } else if (d.error === "slot_unavailable" || d.error === "outside_business_hours") {
        setRestoring({ visit, alternatives: Array.isArray(d.alternatives) ? d.alternatives : [] });
      } else {
        setRestoring(null);
        toast.error(translateApiError(t, d.error) || t.agenda.toastUpdateError);
      }
    } catch {
      toast.error(t.agenda.toastUpdateErrorNet);
    } finally {
      setUpdatingId(null);
    }
  };

  const onFormSaved = (kind: "created" | "updated", calendarSynced: boolean, note?: "calendar_changed") => {
    setFormTarget(null);
    toast.success(kind === "created" ? t.agenda.toastCreated : t.agenda.toastUpdated);
    const notice = calendarNoticeOf(calendarSynced, note);
    if (notice === "changed_there") toast.warning(t.agenda.toastCalendarChangedThere);
    else if (notice === "not_updated") toast.warning(t.agenda.toastCalendarNotUpdated);
    refresh();
  };

  // KPI counts for the viewed month (from the server, not affected by the filters). "Todas" counts visits and calendar
  // events; the KPI cards and the visit tabs count visits only (#210).
  const totalCount = counts.ALL ?? 0;
  const visitsCount = counts.VISITS ?? 0;
  const inCalendarCount = counts[IN_CALENDAR] ?? 0;
  // "En tu calendario" only where a calendar is connected (without one there are no events to list).
  const showCalendarTab = hasCalendarIntegration || inCalendarCount > 0;
  const pendingCount = counts.PENDING ?? 0;
  const confirmedCount = counts.CONFIRMED ?? 0;
  const completedCount = counts.COMPLETED ?? 0;
  const cancelledCount = (counts.CANCELLED ?? 0) + (counts.NO_SHOW ?? 0);

  // Current page of the filtered list
  const filteredAppointments = items;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const selectedDateLabel = selectedDate
    ? new Date(selectedDate + "T12:00:00").toLocaleDateString(locale, { day: "numeric", month: "long" })
    : "";

  // The rows of the view on screen. `items` is the list's last read and is not refreshed while the calendar shows, so
  // the cancel question and the notes dialog look a visit up only here, never in both views at once (arch, #225).
  const shownRows = isList ? items : calendarItems;
  // A status button: "Cancelar" opens its question first; the others act at once, as before.
  const onStatusAsked = (id: string, status: VisitStatus) => {
    if (status !== "CANCELLED") return void updateStatus(id, status);
    const visit = shownRows.find((a) => a.id === id);
    if (visit) setCancelAsk(visit);
  };
  const mismatchFixProps = {
    zone,
    locale,
    canEdit,
    canOverbook,
    onMoved: (synced: boolean, note?: "calendar_changed") => onFormSaved("updated", synced, note),
    onRestored: (gone: boolean) => {
      toast.success(gone ? t.agenda.mismatch.restoredGone : t.agenda.mismatch.restored);
      refresh();
    },
  };
  // One visit's facts and actions: the list's card and the calendar's detail panel take the same ones (#225).
  const visitProps = (appt: AppointmentItem): VisitViewProps => ({
    appt,
    locale,
    canNotes,
    busy: updatingId === appt.id,
    busyStatus: updatingId === appt.id ? updatingStatus : null,
    onStatus: onStatusAsked,
    onRequestConfirmation: requestConfirmation,
    onNotes: setEditingNotesId,
    onEdit: canEdit ? (a) => setFormTarget({ mode: "edit", visit: a }) : undefined,
    onDelete: canDelete ? setDeleting : undefined,
    onRestore: canDelete ? (a) => void restoreVisit(a) : undefined,
    importHref: canImport && importAvailable ? importLinkOf(appt, new Date(), zone) : null,
    // "Color" in the panel (plan color-de-cita): who may move a visit may paint it; the agenda is read again after.
    onColorChanged: canEdit ? refresh : undefined,
    // An imported event's two fixes (#225), or the same two on a visit made in the app whose event moved (#245).
    mismatchFix: appt.importMismatch ? (
      <MismatchFix event={appt} {...mismatchFixProps} />
    ) : nativeFixEventOf(appt) ? (
      <MismatchFix native event={nativeFixEventOf(appt)!} {...mismatchFixProps} />
    ) : recreateEventOffered(appt, canEdit, calendarAccount?.provider === "GOOGLE", new Date()) ? (
      // The event is gone (D6), or an imported visit has none (D8): only a person's press makes it again (#245).
      <RecreateEvent
        visitId={appt.id}
        imported={appt.bookingChannel === "IMPORT"}
        when={startText(appt.appointmentDate, zone, locale)}
        onDone={() => {
          toast.success(t.agenda.mismatch.recreated);
          refresh();
        }}
      />
    ) : null,
  });
  const cardFor = (appt: AppointmentItem) => <AppointmentCard key={appt.id} {...visitProps(appt)} />;
  const detailFor = (appt: AppointmentItem) => <VisitDetail {...visitProps(appt)} />;
  const noteVisit = editingNotesId ? shownRows.find((a) => a.id === editingNotesId) ?? null : null;

  // The status chips and the search box serve the list and the calendar alike (#225): same rows, same counts.
  const statusRow = (
    <div className="flex items-start gap-3">
      <span className="w-14 shrink-0 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
        {t.agenda.filterStatus}
      </span>
      <div role="group" aria-label={t.agenda.filterStatus} className="flex flex-wrap items-center gap-1.5">
        {[
          { id: "ALL", label: t.agenda.tabAll, count: totalCount },
          { id: "PENDING", label: t.agenda.tabPending, count: pendingCount },
          { id: "CONFIRMED", label: t.agenda.tabConfirmed, count: confirmedCount },
          { id: "COMPLETED", label: t.agenda.tabCompleted, count: completedCount },
          { id: "CANCELLED", label: t.agenda.tabCancelled, count: cancelledCount },
          ...(showCalendarTab ? [{ id: IN_CALENDAR, label: t.agenda.tabInCalendar, count: inCalendarCount }] : []),
          ...(canDelete ? [{ id: "DELETED", label: t.agenda.tabDeleted, count: counts.DELETED ?? 0 }] : []),
        ].map((tab) => (
          <FilterChip key={tab.id} active={activeTab === tab.id} onClick={() => changeTab(tab.id)}>
            {tab.label} {tab.count > 0 && `(${tab.count})`}
          </FilterChip>
        ))}
      </div>
    </div>
  );
  const searchBox = (
    <div className="relative min-w-[220px]">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={15} />
      <input
        type="text"
        placeholder={t.agenda.searchPlaceholder}
        aria-label={t.agenda.searchPlaceholder}
        value={searchTerm}
        onChange={(e) => changeSearch(e.target.value)}
        className="input pl-9 text-xs py-2 w-full bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 rounded-xl"
      />
    </div>
  );

  return (
    <AgendaColorsProvider value={agendaColors}>
    <div className="space-y-6">
      {/* ── HEADER ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
            <CalendarIcon className="text-primary" size={26} aria-hidden="true" />
            {t.agenda.title}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            {t.agenda.subtitle}
          </p>
        </div>

        {/* Header actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* One entry point to the calendar connection: it shows the state and opens App Store > Integrations. */}
          {canOpenApps ? (
            <>
            <Link
              href="/admin/apps"
              title={calendarAccount?.email ? fill(t.agenda.calendarAccount, { email: calendarAccount.email }) : undefined}
              className={
                hasCalendarIntegration
                  ? "hidden sm:inline-flex items-center gap-2 max-w-sm px-3 py-2 rounded-lg bg-primary/10 hover:bg-primary/15 text-sm font-medium text-gray-800 dark:text-gray-100 transition-colors duration-150"
                  : "btn-secondary hidden sm:inline-flex items-center gap-2 shrink-0"
              }
            >
              {hasCalendarIntegration ? (
                <>
                  <CheckCircle2 size={16} className="text-primary shrink-0" aria-hidden="true" />
                  <span className="shrink-0">{calendarAccount?.provider === "MICROSOFT" ? t.agenda.outlookSynced : t.agenda.gcalSynced}</span>
                  {calendarAccount?.email && (
                    <span className="min-w-0 truncate font-normal text-gray-600 dark:text-gray-300">{calendarAccount.email}</span>
                  )}
                </>
              ) : (
                <span>{t.agenda.connectCalendar}</span>
              )}
            </Link>
            {/* "Colores de citas", the calendar's colors and what cancelling does (P12): admin only, opens the window in Apps. */}
            {hasCalendarIntegration && calendarAccount?.provider === "GOOGLE" && (
              <Link
                href="/admin/apps?cancelSettings=1"
                title={t.crm.apps.cancelSettings.fromAgenda}
                aria-label={t.crm.apps.cancelSettings.fromAgenda}
                className="hidden sm:inline-flex items-center justify-center h-9 w-9 rounded-lg bg-primary/10 hover:bg-primary/15 text-primary transition-colors duration-150"
              >
                <Settings2 size={16} aria-hidden="true" />
              </Link>
            )}
            </>
          ) : hasCalendarIntegration ? (
            <span className="hidden sm:inline-flex items-center gap-1.5 max-w-sm px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-xs font-semibold border border-gray-200 dark:border-gray-800">
              <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
              <span className="shrink-0">{calendarAccount?.provider === "MICROSOFT" ? t.agenda.outlookSynced : t.agenda.gcalSynced}</span>
            </span>
          ) : null}

          <button
            onClick={() => setRefreshKey((k) => k + 1)}
            title={t.agenda.reload}
            aria-label={t.agenda.reload}
            className="btn-secondary inline-flex items-center justify-center min-h-11 sm:min-h-0 shrink-0 px-3"
          >
            <RefreshCw size={16} aria-hidden="true" />
          </button>
          {canImport && importAvailable && (
            <Link href="/admin/citas/importar" className="btn-secondary inline-flex items-center gap-2 min-h-11 sm:min-h-0 shrink-0">
              <CalendarArrowDown size={16} aria-hidden="true" />
              {t.agenda.importFromCalendar}
            </Link>
          )}
          {canBook && isBookingEnabled && (
            <button
              onClick={() => setFormTarget({ mode: "create" })}
              className="btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0 shrink-0"
            >
              <Plus size={18} aria-hidden="true" />
              {t.agenda.newAppointment}
            </button>
          )}
        </div>
      </div>

      {/* ── KPI cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 ">{t.agenda.kpiTotal}</p>
          <p className="text-3xl font-semibold text-gray-900 dark:text-white mt-1">{visitsCount}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 ">{t.agenda.kpiPending}</p>
          <p className="text-3xl font-semibold text-gray-900 dark:text-white mt-1">{pendingCount}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 ">{t.agenda.kpiConfirmed}</p>
          <p className="text-3xl font-semibold text-gray-900 dark:text-white mt-1">{confirmedCount}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 ">{t.agenda.kpiCompleted}</p>
          <p className="text-3xl font-semibold text-gray-900 dark:text-white mt-1">{completedCount}</p>
        </div>
      </div>

      {/* ── View: month, week, day (calendar, #225) or list ── */}
      <AgendaViewSwitch value={agendaView} onChange={setAgendaView} />

      {agendaView !== "list" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0">{statusRow}</div>
            {searchBox}
          </div>
          <AgendaCalendar
            view={agendaView}
            status={activeTab}
            q={searchTerm}
            refreshKey={refreshKey}
            paused={Boolean(formTarget || deleting || restoring || editingNotesId)}
            onData={onCalendarData}
            onCreateAt={canBook && isBookingEnabled ? (slot) => setFormTarget({ mode: "create", slot }) : undefined}
            renderVisit={detailFor}
            initialDate={calendarDate}
            onNavigate={onCalendarNavigate}
            canMove={canEdit}
            canOverbook={canOverbook}
            onMoved={(synced, note) => onFormSaved("updated", synced, note)}
            onDragRefused={(message) => toast.error(message)}
          />
        </div>
      )}

      {/* ── Agenda workspace (mini calendar + unified list) ── */}
      {isList && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: mini calendar picker */}
        {/* Pinned only beside the list (large screens); on a phone it scrolls away instead of covering the visits. */}
        <div className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6">
          <MiniCalendar
            viewYear={viewYear}
            viewMonth={viewMonth}
            onMonthChange={changeMonth}
            appointmentDays={appointmentDays}
            selectedDate={selectedDate}
            onSelectDate={changeDate}
          />

          {selectedDate && (
            <div className="mt-3 p-3 rounded-xl bg-gray-100 dark:bg-gray-800 border border-primary/10 dark:border-primary/40 text-xs text-primary flex items-center justify-between">
              <span className="font-medium">{fill(t.agenda.filteredBy, { date: selectedDateLabel })}</span>
              <button onClick={() => changeDate("")} className="font-semibold underline text-primary hover:text-secondary">
                {t.agenda.clear}
              </button>
            </div>
          )}
        </div>

        {/* Right column: filters + unified appointments list */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {/* Filters: the day scope and the status each have their own labeled row; search sits on the right */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-start gap-3">
                <span className="w-14 shrink-0 py-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                  {t.agenda.filterDate}
                </span>
                <div role="group" aria-label={t.agenda.filterDate} className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: "today", label: t.agenda.dateToday, active: selectedDate === todayKey, date: todayKey },
                    ...(selectedDate && selectedDate !== todayKey
                      ? [{ id: "picked", label: selectedDateLabel, active: true, date: selectedDate }]
                      : []),
                    { id: "all", label: t.agenda.dateAll, active: selectedDate === "", date: "" },
                  ].map((chip) => (
                    <FilterChip key={chip.id} active={chip.active} onClick={() => changeDate(chip.date)}>
                      {chip.label}
                    </FilterChip>
                  ))}
                </div>
              </div>
              {statusRow}
            </div>
            {searchBox}
          </div>

          {/* Appointment list */}
          {loading ? (
            <div className="card p-12 text-center text-gray-400 rounded-xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800">
              <Clock className="size-7 mx-auto animate-spin mb-2 text-primary" />
              <p className="text-sm">{t.agenda.loading}</p>
            </div>
          ) : filteredAppointments.length === 0 ? (
            <div className="card p-12 text-center text-gray-400 rounded-xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800">
              <CalendarIcon className="size-9 mx-auto mb-3 opacity-25" />
              <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">{t.agenda.emptyTitle}</p>
              <p className="text-xs mt-1 text-gray-500">
                {selectedDate ? fill(t.agenda.emptyForDate, { date: selectedDateLabel }) : t.agenda.emptyDesc}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredAppointments.map(cardFor)}
            </div>
          )}
          {!loading && totalPages > 1 && (
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
          )}
        </div>
      </div>
      )}

      {/* ── Clinical notes (shared with the patient page) ── */}
      {canNotes && editingNotesId && noteVisit && (
        <VisitNoteDialog
          visitId={editingNotesId}
          initialText={noteVisit.internalNotes || ""}
          onClose={() => setEditingNotesId(null)}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}

      {/* ── New / edit visit (ticket #103) ── */}
      {formTarget && (
        <AppointmentFormPanel
          target={formTarget}
          canOverbook={canOverbook}
          locale={locale}
          onClose={() => setFormTarget(null)}
          onSaved={onFormSaved}
        />
      )}

      {/* ── Cancel: asked first (#225); nothing is sent until "Sí, cancelar" ── */}
      {cancelAsk && (
        <CancelVisitConfirm
          visit={cancelAsk}
          zone={zone}
          locale={locale}
          busy={updatingId === cancelAsk.id}
          onConfirm={() => {
            const id = cancelAsk.id;
            void updateStatus(id, "CANCELLED").finally(() => setCancelAsk(null));
          }}
          onCancel={() => setCancelAsk(null)}
        />
      )}

      {/* ── Delete (soft): the visit can be restored from "Eliminadas" ── */}
      {deleting && (
        <ConfirmModal
          title={t.agenda.deleteTitle}
          message={t.agenda.deleteMessage}
          confirmLabel={t.agenda.deleteConfirm}
          variant="danger"
          isBusy={updatingId === deleting.id}
          onConfirm={() => void deleteVisit()}
          onCancel={() => setDeleting(null)}
        />
      )}

      {/* ── Restore into a taken slot: pick one of the nearest free times ── */}
      {restoring && (
        <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4" onClick={() => setRestoring(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-times-title"
            className="bg-white dark:bg-gray-950 rounded-xl shadow-lg w-full max-w-md p-6 border border-gray-200 dark:border-gray-800 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="restore-times-title" className="text-lg font-semibold text-gray-900 dark:text-white">
              {t.agenda.alternativesTitle}
            </h3>
            <AlternativesPicker
              alternatives={restoring.alternatives}
              locale={locale}
              disabled={updatingId === restoring.visit.id}
              onPick={(slot) => void restoreVisit(restoring.visit, slot)}
            />
            <div className="flex justify-end">
              <button onClick={() => setRestoring(null)} className="btn-ghost px-5 py-2.5 text-sm font-semibold">
                {t.agenda.form.cancel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </AgendaColorsProvider>
  );
}

export default function AdminCitasPage() {
  const { t } = useTranslation();
  return (
    <Suspense fallback={<div className="p-12 text-center text-gray-400">{t.agenda.suspense}</div>}>
      <CitasContent />
    </Suspense>
  );
}
