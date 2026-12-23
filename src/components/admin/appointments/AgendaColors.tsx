"use client";
// src/components/admin/appointments/AgendaColors.tsx
// The business's agenda colors (plan colores-cita-espejo, part C, #255) for every piece of the agenda: the calendar
// block, the legend, the list card and the visit panel. The page and the calendar provide what their last answer of
// GET /api/appointments said (`agendaColors`); with nothing said yet, the brand's tones. FullCalendar renders each
// block through a React portal, so the blocks read this context too.
import { createContext, useContext, type ReactNode } from "react";
import { BRAND_ONLY, stateFillOf, type AgendaColors, type StateFill } from "@/lib/agenda-state-color";
import type { AgendaLook } from "@/lib/agenda-event-look";

const AgendaColorsContext = createContext<AgendaColors>(BRAND_ONLY);

export function AgendaColorsProvider({ value, children }: { readonly value: AgendaColors; readonly children: ReactNode }) {
  return <AgendaColorsContext.Provider value={value}>{children}</AgendaColorsContext.Provider>;
}

export function useAgendaColors(): AgendaColors {
  return useContext(AgendaColorsContext);
}

/** The fill of one look with the business's colors; the own color wins while the visit is active. */
export function useStateFill(look: AgendaLook, ownColorId: string | null | undefined): StateFill {
  return stateFillOf(look, useAgendaColors(), ownColorId);
}
