"use client";
// src/components/admin/appointments/calendar/useAgendaRange.ts
// Ticket #225: the calendar view's data. One read per visible range with the page's status and search filters
// (GET /api/appointments?from&to), the same rows, counts and rules as the list. It refreshes itself every minute
// while the tab is visible and when the tab comes back, and never while the person drags or has a panel open:
// each read also asks the connected calendar, so it never runs more often than AUTO_REFRESH_MS.
import { useEffect, useRef, useState } from "react";
import type { AgendaRange } from "@/lib/agenda-range";
import type { BusinessHours } from "@/lib/business-hours";
import { parseAgendaColors, type AgendaColors } from "@/lib/agenda-state-color";
import type { AppointmentItem } from "../types";

export const AUTO_REFRESH_MS = 60_000;
/** How often the hook looks at the clock (no network): a read happens once AUTO_REFRESH_MS have passed. */
const CHECK_EVERY_MS = 15_000;

export interface AgendaRangeAnswer {
  readonly items: AppointmentItem[];
  readonly counts: Record<string, number>;
  readonly total: number;
  readonly truncated: boolean;
  readonly hours: BusinessHours | null;
  /** The business's colors of the states (plan colores-cita-espejo, part C). */
  readonly colors: AgendaColors;
}

interface Options {
  readonly range: AgendaRange | null;
  readonly status: string;
  readonly q: string;
  /** Bumped by the page after a save: read again at once. */
  readonly refreshKey: number;
  /** True while a drag, a question or a panel is open: the automatic refresh waits. */
  readonly paused: boolean;
}

export function useAgendaRange({ range, status, q, refreshKey, paused }: Options) {
  const [data, setData] = useState<AgendaRangeAnswer | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  // When the last read started: coming back to the tab reads again only if a minute has passed.
  const lastReadRef = useRef(0);
  const from = range?.from ?? "";
  const to = range?.to ?? "";

  useEffect(() => {
    if (!from || !to) return;
    let ignore = false;
    const params = new URLSearchParams({ from, to, status });
    if (q.trim()) params.set("q", q.trim());
    setLoading(true);
    const timer = setTimeout(async () => {
      lastReadRef.current = Date.now();
      try {
        const res = await fetch(`/api/appointments?${params.toString()}`, { cache: "no-store" });
        const d = await res.json();
        if (!res.ok || !Array.isArray(d?.items)) throw new Error("agenda_read_failed");
        if (ignore) return;
        setData({
          items: d.items,
          counts: d.counts ?? {},
          total: d.total ?? d.items.length,
          truncated: d.truncated === true,
          hours: d.hours ?? null,
          colors: parseAgendaColors(d.agendaColors),
        });
        setFailed(false);
      } catch {
        if (!ignore) setFailed(true);
      } finally {
        if (!ignore) setLoading(false);
      }
    }, 200);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [from, to, status, q, refreshKey, tick]);

  // The automatic refresh: every minute while visible, and on coming back to the tab; never while paused.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible" || pausedRef.current) return;
      if (Date.now() - lastReadRef.current < AUTO_REFRESH_MS) return;
      setTick((n) => n + 1);
    };
    const id = window.setInterval(again, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  return { data, loading, failed };
}
