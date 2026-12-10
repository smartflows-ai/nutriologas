// tests/helpers/booking-scenarios.ts
// Real catalog cases by business vertical, with who must be able to book each one. Shared by the scenario tests.
// "store" = visible in the store, "botSees" = the bot is told it exists, "web" and "bot" = a customer books it alone,
// "team" = the owner or staff book it from the panel.
export type Handling = "AUTO" | "INFO_THEN_STAFF" | "STAFF_ONLY";

export interface ScenarioItem {
  itemType: "PHYSICAL" | "SERVICE" | "PACKAGE" | "SUBSCRIPTION";
  requiresBooking: boolean;
  durationMinutes: number | null;
  isActive: boolean;
  botHandling: Handling;
}

export interface Scenario {
  vertical: string;
  name: string;
  tenantBooking: boolean;
  item: ScenarioItem;
  expect: { store: boolean; botSees: boolean; web: boolean; bot: boolean; team: boolean };
}

const open = (partial: Partial<ScenarioItem>): ScenarioItem => ({
  itemType: "SERVICE", requiresBooking: true, durationMinutes: 30, isActive: true, botHandling: "AUTO", ...partial,
});
const yes = { store: true, botSees: true, web: true, bot: true, team: true };
const teamOnlyShown = { store: true, botSees: true, web: false, bot: false, team: true };
const teamOnlyHidden = { store: false, botSees: false, web: false, bot: false, team: true };
const infoOnly = { store: true, botSees: true, web: false, bot: false, team: false };

export const SCENARIOS: Scenario[] = [
  { vertical: "HEALTH", name: "General consultation", tenantBooking: true, item: open({}), expect: yes },
  { vertical: "HEALTH", name: "HPV vaccine, 5 minutes", tenantBooking: true, item: open({ durationMinutes: 5 }), expect: yes },
  { vertical: "HEALTH", name: "Laser cone, 90 minutes, a person handles it", tenantBooking: true, item: open({ durationMinutes: 90, botHandling: "INFO_THEN_STAFF" }), expect: teamOnlyShown },
  { vertical: "HEALTH", name: "Sensitive study, no details to the bot", tenantBooking: true, item: open({ botHandling: "STAFF_ONLY" }), expect: teamOnlyShown },
  { vertical: "HEALTH", name: "Follow-up visit only the team gives (hidden)", tenantBooking: true, item: open({ isActive: false }), expect: teamOnlyHidden },
  { vertical: "HEALTH", name: "Aesthetic laser 30 min: visible, customers cannot book it alone", tenantBooking: true, item: open({ requiresBooking: false }), expect: { store: true, botSees: true, web: false, bot: false, team: true } },
  { vertical: "VETERINARY", name: "Bath or vaccine", tenantBooking: true, item: open({ durationMinutes: 45 }), expect: yes },
  { vertical: "VETERINARY", name: "Surgery, a person handles it", tenantBooking: true, item: open({ durationMinutes: 120, botHandling: "INFO_THEN_STAFF" }), expect: teamOnlyShown },
  { vertical: "PET_CARE", name: "Pet hotel by nights, quoted (information, 3 days)", tenantBooking: true, item: open({ requiresBooking: false, durationMinutes: 4320 }), expect: infoOnly },
  { vertical: "PET_CARE", name: "Pet hotel quoted, no duration", tenantBooking: true, item: open({ requiresBooking: false, durationMinutes: null }), expect: infoOnly },
  { vertical: "TOURISM", name: "One-day tour of 8 hours", tenantBooking: true, item: open({ durationMinutes: 480 }), expect: yes },
  { vertical: "TRAVEL", name: "Honeymoon trip quoted (information, 5 days)", tenantBooking: true, item: open({ requiresBooking: false, durationMinutes: 7200, botHandling: "INFO_THEN_STAFF" }), expect: infoOnly },
  { vertical: "SERVICES", name: "Haircut", tenantBooking: true, item: open({}), expect: yes },
  { vertical: "SERVICES", name: "Warranty visit (hidden)", tenantBooking: true, item: open({ isActive: false }), expect: teamOnlyHidden },
  { vertical: "SERVICES", name: "Membership (subscription, no time)", tenantBooking: true, item: open({ itemType: "SUBSCRIPTION", requiresBooking: false, durationMinutes: null }), expect: infoOnly },
  { vertical: "SERVICES", name: "Package that already had booking on", tenantBooking: true, item: open({ itemType: "PACKAGE", durationMinutes: null }), expect: yes },
  { vertical: "ECOMMERCE", name: "Optional installation, booking on", tenantBooking: true, item: open({ durationMinutes: 60 }), expect: yes },
  { vertical: "ECOMMERCE", name: "Physical product", tenantBooking: true, item: open({ itemType: "PHYSICAL", requiresBooking: false, durationMinutes: null }), expect: infoOnly },
  { vertical: "ECOMMERCE", name: "Service in a store with booking off", tenantBooking: false, item: open({ durationMinutes: 60 }), expect: infoOnly },
  { vertical: "HEALTH", name: "Old bookable service saved with no duration", tenantBooking: true, item: open({ durationMinutes: null }), expect: yes },
];
