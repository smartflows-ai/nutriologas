// src/components/admin/whatsapp/messages/messages-model.ts
// What the "Mensajes personalizados" screen shows: the messages in the order the patient receives them, which tags
// each text offers, the state of each text (default, own, or one that cannot be sent) and a preview with sample data.
// Pure and free of server code (it runs in the browser): it only reads the rules and the dictionaries.
import { es } from "@/i18n/es";
import { en } from "@/i18n/en";
import { LABEL_TO_KEY, hasDeadlineTag, hasVisitDetailTags, templateIssues, type TemplateKind, type TokenKey } from "@/lib/reminder-template-rules";

/** The Tenant columns the screen edits. */
export type MessageField =
  | "reminderTemplate"
  | "confirmationTemplate"
  | "deadlineNoticeTemplate"
  | "confirmedTemplate"
  | "movedTemplate"
  | "cancelledTemplate"
  | "cancellationTemplate"
  | "completionTemplate"
  | "greetingTemplate";

export type Texts = Record<MessageField, string | null>;
export type MessageLanguage = "es" | "en";

export type SectionId = "before" | "confirmed" | "reminder" | "change" | "after" | "first";

export type MessageId = "request" | "reminder" | "confirmed" | "moved" | "cancelled" | "released" | "completion" | "greeting";

/** One editable text. A message is one text, except the request to confirm: it goes with the release notice. */
export interface PieceDef {
  field: MessageField;
  kind: TemplateKind;
  /** The key of the language default in `customerMessages`. */
  defaultKey:
    | "reminderTemplate"
    | "confirmationRequestTemplate"
    | "deadlineNoticeTemplate"
    | "ownerConfirmedText"
    | "movedText"
    | "cancelledNoticeTemplate"
    | "cancellationTemplate"
    | "completionTemplate"
    | "greetingTemplate";
}

export interface MessageDef {
  id: MessageId;
  section: SectionId;
  pieces: PieceDef[];
  /** The reminder messages depend on the reminders being on; the thanks one has its own switch. */
  needsReminders?: boolean;
  /** The message needs the business to take bookings. */
  needsBooking: boolean;
  /** The text only goes out when a visit is released: with the automatic release off it is sent by hand only. */
  needsRelease?: boolean;
}

export const MESSAGES: readonly MessageDef[] = [
  { id: "greeting", section: "first", needsBooking: false, pieces: [{ field: "greetingTemplate", kind: "greeting", defaultKey: "greetingTemplate" }] },
  {
    id: "request",
    section: "before",
    needsReminders: true,
    needsBooking: true,
    pieces: [
      { field: "confirmationTemplate", kind: "confirmation", defaultKey: "confirmationRequestTemplate" },
      { field: "deadlineNoticeTemplate", kind: "deadlineNotice", defaultKey: "deadlineNoticeTemplate" },
    ],
  },
  { id: "confirmed", section: "confirmed", needsBooking: true, pieces: [{ field: "confirmedTemplate", kind: "confirmed", defaultKey: "ownerConfirmedText" }] },
  { id: "reminder", section: "reminder", needsReminders: true, needsBooking: true, pieces: [{ field: "reminderTemplate", kind: "reminder", defaultKey: "reminderTemplate" }] },
  { id: "moved", section: "change", needsBooking: true, pieces: [{ field: "movedTemplate", kind: "moved", defaultKey: "movedText" }] },
  { id: "cancelled", section: "change", needsBooking: true, pieces: [{ field: "cancelledTemplate", kind: "cancelled", defaultKey: "cancelledNoticeTemplate" }] },
  {
    id: "released",
    section: "change",
    needsReminders: true,
    needsRelease: true,
    needsBooking: true,
    pieces: [{ field: "cancellationTemplate", kind: "cancellation", defaultKey: "cancellationTemplate" }],
  },
  { id: "completion", section: "after", needsBooking: true, pieces: [{ field: "completionTemplate", kind: "completion", defaultKey: "completionTemplate" }] },
];

export const SECTION_ORDER: readonly SectionId[] = ["first", "before", "confirmed", "reminder", "change", "after"];

/** Every piece, flat. */
export const ALL_PIECES: readonly PieceDef[] = MESSAGES.flatMap((m) => m.pieces);

export function pieceOf(field: MessageField): PieceDef {
  const found = ALL_PIECES.find((p) => p.field === field);
  if (!found) throw new Error(`unknown message field ${field}`);
  return found;
}

export function messageOfField(field: MessageField): MessageDef {
  return MESSAGES.find((m) => m.pieces.some((p) => p.field === field)) as MessageDef;
}

const COMMON: TokenKey[] = ["servicio", "fecha", "hora", "zona", "negocio", "nombre", "responsable"];

/**
 * The tags a text offers, in the order of the buttons. Only what is valid for that text (the same rules as the save):
 * the deadline only in the notice of the release, the place only where there is a place to go to, the booking link only in
 * the thanks, the pet only for a business that has pets, and the greeting only business data.
 */
export function tokensFor(kind: TemplateKind, usesPets: boolean): TokenKey[] {
  if (kind === "greeting") return ["negocio", "responsable", "privacidad"];
  const common: TokenKey[] = usesPets ? [...COMMON, "mascota"] : COMMON;
  switch (kind) {
    case "reminder":
    case "confirmation":
    case "confirmed":
    case "moved":
      return [...common, "ubicacion"];
    case "deadlineNotice":
      return [...common, "hora_limite"];
    case "completion":
      return [...common, "agendar"];
    default:
      return common;
  }
}

/** The language default of a piece. */
export function defaultTextOf(piece: PieceDef, language: MessageLanguage): string {
  const dictionary = language === "en" ? en : es;
  return dictionary.customerMessages[piece.defaultKey];
}

export type PieceState = "default" | "custom" | "invalid";

/** `invalid`: a saved text that cannot be sent as written (the default goes out instead). */
export function pieceState(texts: Texts, piece: PieceDef): PieceState {
  const stored = texts[piece.field]?.trim();
  if (!stored) return "default";
  return templateIssues(stored, piece.kind).length > 0 ? "invalid" : "custom";
}

/** The text that really goes out: the saved one when it can be sent, the language default otherwise. */
export function effectiveText(texts: Texts, piece: PieceDef, language: MessageLanguage): string {
  const stored = texts[piece.field]?.trim();
  return stored && pieceState(texts, piece) === "custom" ? stored : defaultTextOf(piece, language);
}

const SAMPLE: Record<MessageLanguage, Record<TokenKey, string>> = {
  es: {
    servicio: "Consulta",
    fecha: "jueves, 18 de diciembre",
    hora: "10:30 a.m.",
    hora_limite: "8:30 a.m.",
    negocio: "Tu negocio",
    nombre: "Laura",
    ubicacion: "Calle 1 #23. Cómo llegar: enlace",
    responsable: "Ana Ruiz",
    zona: "hora de tu ciudad",
    privacidad: "enlace de privacidad",
    mascota: "Luna",
    agendar: "tunegocio.newaigent.com/agendar",
  },
  en: {
    servicio: "Appointment",
    fecha: "Thursday, December 18",
    hora: "10:30 AM",
    hora_limite: "8:30 AM",
    negocio: "Your business",
    nombre: "Laura",
    ubicacion: "1 Main St. Directions: link",
    responsable: "Ana Ruiz",
    zona: "your city time",
    privacidad: "privacy link",
    mascota: "Luna",
    agendar: "yourbusiness.newaigent.com/agendar",
  },
};

/** The text filled with sample data: only to show the owner how it reads, never sent. Unknown tags are left as typed. */
export function fillSample(template: string, language: MessageLanguage, usesPets: boolean): string {
  const filled = template.replace(/\[([^\[\]]+)\]/g, (match, label: string) => {
    const key = LABEL_TO_KEY.get(label.trim().toLowerCase());
    if (!key) return match;
    if (key === "mascota" && !usesPets) return "";
    return SAMPLE[language][key];
  });
  // A tag that was left empty must not leave a gap before the punctuation.
  return filled.replace(/[ \t]+([,.;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ");
}

export interface Segment {
  field: MessageField;
  state: PieceState;
  /** The effective text with sample data. */
  text: string;
  /** The lines about the visit that go above a request that names none (not part of the editable text). */
  intro?: string;
  /** Shown so nothing seems deleted, but not sent with the current settings. */
  off?: boolean;
}

export interface Bubble {
  id: MessageId;
  section: SectionId;
  segments: Segment[];
  /** The saved request already carries the deadline: it is a whole message and no separate notice goes out. */
  legacyWhole: boolean;
}

/**
 * The text of a piece as it goes out (src/lib/visit-messages.ts): without a release the request carries no deadline,
 * so a text that states one is replaced by the short request; the default reminder ends with its footer.
 */
function sentText(texts: Texts, piece: PieceDef, language: MessageLanguage, releases: boolean): string {
  const dictionary = language === "en" ? en : es;
  const text = effectiveText(texts, piece, language);
  const isDefault = pieceState(texts, piece) !== "custom";
  if (piece.field === "confirmationTemplate" && !releases && (isDefault || hasDeadlineTag(text))) {
    return dictionary.customerMessages.importConfirmRequest;
  }
  if (piece.field === "reminderTemplate" && isDefault) return `${text}\n\n${dictionary.customerMessages.plainFooter}`;
  return text;
}

/** The message as the patient reads it: every piece, joined as the sender joins them. */
export function bubbleOf(
  def: MessageDef,
  texts: Texts,
  language: MessageLanguage,
  usesPets: boolean,
  view: { asks?: boolean; releases?: boolean } = {},
): Bubble {
  const asks = view.asks !== false;
  const releases = view.releases !== false;
  const legacyWhole =
    def.id === "request" &&
    pieceState(texts, pieceOf("confirmationTemplate")) === "custom" &&
    hasDeadlineTag(texts.confirmationTemplate ?? "");
  // The sentence about the deadline is sent only when the business asks to confirm AND releases visits by itself.
  const pieces = legacyWhole ? def.pieces.filter((p) => p.field !== "deadlineNoticeTemplate") : def.pieces;
  const segments = pieces.map((piece) => {
    const text = sentText(texts, piece, language, releases && asks);
    const off = piece.field === "deadlineNoticeTemplate" && !(releases && asks);
    const segment: Segment = { field: piece.field, state: pieceState(texts, piece), text: fillSample(text, language, usesPets), ...(off ? { off } : {}) };
    if (piece.field !== "confirmationTemplate" || hasVisitDetailTags(text)) return segment;
    const details = (language === "en" ? en : es).customerMessages.confirmationDetails;
    return { ...segment, intro: fillSample(details, language, usesPets) };
  });
  return { id: def.id, section: def.section, segments, legacyWhole };
}

/** "1 día", "3 días" for whole days, hours otherwise. */
export function durationText(minutes: number, words: { durationHours: string; durationDay: string; durationDays: string }): string {
  if (minutes % 1440 !== 0) return words.durationHours.replace("{n}", String(minutes / 60));
  return minutes === 1440 ? words.durationDay : words.durationDays.replace("{n}", String(minutes / 1440));
}

export interface Flags {
  bookingEnabled: boolean;
  remindersEnabled: boolean;
  /** The business asks to confirm AND releases by itself (missing counts as yes). */
  releases?: boolean;
  /** The business asks to confirm (missing counts as yes). */
  asks?: boolean;
  /** The business sends the reminder (missing counts as yes). */
  reminds?: boolean;
}

/** The messages the business sees: the ones about visits only when it takes bookings. */
export function visibleMessages(flags: Flags): MessageDef[] {
  return MESSAGES.filter((m) => !m.needsBooking || flags.bookingEnabled);
}

/** Why a message is shown dimmed: the reminders are off, or the visits are not released by themselves. */
export function dimReason(def: MessageDef, flags: Flags): "reminders" | "confirmation" | "reminder" | "release" | null {
  if (def.needsReminders && !flags.remindersEnabled) return "reminders";
  if (def.id === "request" && flags.asks === false) return "confirmation";
  if (def.id === "reminder" && flags.reminds === false) return "reminder";
  if (def.needsRelease && flags.releases === false) return "release";
  return null;
}

/** A message that depends on the reminders (or on the release) is shown dimmed when they are off. */
export function isDimmed(def: MessageDef, flags: Flags): boolean {
  return dimReason(def, flags) !== null;
}

/** The business's own switch of a message (a notice it can turn off), or null when the message has none. */
export type SwitchField = "completionMessageEnabled" | "confirmedNoticeEnabled" | "movedNoticeEnabled" | "cancelledNoticeEnabled";

export const SWITCH_OF: Partial<Record<MessageId, SwitchField>> = {
  completion: "completionMessageEnabled",
  confirmed: "confirmedNoticeEnabled",
  moved: "movedNoticeEnabled",
  cancelled: "cancelledNoticeEnabled",
};

/** How many of the shown texts the business wrote (a text that cannot be sent does not count as its own). */
export function customizedCount(texts: Texts, flags: Flags): { custom: number; total: number } {
  // A text that cannot go out (the deadline sentence with the release off) is not counted.
  const pieces = visibleMessages(flags)
    .flatMap((m) => m.pieces)
    .filter((p) => !(p.field === "deadlineNoticeTemplate" && (flags.releases === false || flags.asks === false)));
  return { custom: pieces.filter((p) => pieceState(texts, p) === "custom").length, total: pieces.length };
}
