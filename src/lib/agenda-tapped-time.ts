// src/lib/agenda-tapped-time.ts
// Ticket #225: a time tapped on the agenda calendar opens "Nueva cita" there. Once the service's free times load,
// the tapped time either shows as chosen (it is one of them and free) or is let go with a line that says so, so the
// form never sends a time the person cannot see. The owner (overbook) keeps it in view under "Elegir otra hora".
// Pure; the form wires it (useAppointmentForm).

export type TappedTimeOutcome =
  | "selected" // a free time of the grid: it shows as chosen
  | "manual" // not offered, but the person may book on top or outside hours: kept in the typed time field
  | "dropped"; // not offered: cleared, and the form says it is not available

export function tappedTimeOutcome(
  time: string,
  slots: readonly { readonly time: string; readonly available: boolean }[],
  canOverbook: boolean,
): TappedTimeOutcome {
  if (slots.some((slot) => slot.time === time && slot.available)) return "selected";
  return canOverbook ? "manual" : "dropped";
}
