"use client";
// src/components/admin/appointments/useAppointmentForm.ts
// State and actions of the "Nueva cita" / "Editar cita" form of /admin/citas (ticket #103).
// The server re-checks everything; this hook only fills the form, loads the free times and reports errors.
// One action at a time: a double click never creates two visits.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "@/i18n";
import { localeFor } from "@/lib/utils";
import { useConfirm } from "@/components/ui/feedback/useConfirm";
import { feedbackErrorText } from "@/components/ui/feedback/feedback-error";
import { markSlots } from "@/lib/business-hours";
import { clinicDateKeyOf, clinicDateTime, clinicTimeOf } from "@/lib/clinic-time";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { isSyntheticEmail, parseAge } from "@/lib/patient-intake";
import { cleanCompanionName, isMinor, isPlausibleCompanionName, panelMinorsNotice, type MinorsPolicy } from "@/lib/minors-policy";
import { patientKeyOf } from "@/lib/patient-key";
import { buildFullPhone, defaultDialCodeForZone, splitFullPhone } from "@/lib/phone";
import type { VisitPrefill } from "@/lib/chat-appointment";
import { isPlausibleFullName } from "@/lib/full-name";
import type { AppointmentItem, FreeSlot, ServiceOption, VisitModality } from "./types";
import { visitQuestion, visitWhen } from "./visit-feedback";

export type FormTarget =
  /** prefill: a new visit started from a WhatsApp chat (src/lib/chat-appointment.ts). */
  | { readonly mode: "create"; readonly prefill?: VisitPrefill }
  | { readonly mode: "edit"; readonly visit: AppointmentItem };

const LOOKUP_DELAY_MS = 500;
const REFUSED_WITH_TIMES = new Set(["slot_unavailable", "slot_calendar_busy", "slot_same_patient", "slot_space_full", "outside_business_hours"]);

interface Options {
  readonly target: FormTarget;
  /** Owner only: may save outside business hours or on top of another visit after confirming. */
  readonly canOverbook: boolean;
  /** `calendarSynced: false` when a connected calendar could not be updated (the visit itself was saved). */
  readonly onSaved: (kind: "created" | "updated", calendarSynced: boolean) => void;
}

function useKnownPatient(phone: string, enabled: boolean) {
  const [patient, setPatient] = useState<{ name: string | null; age: number | null; email: string | null } | null>(null);
  useEffect(() => {
    setPatient(null);
    if (!enabled || !patientKeyOf(phone)) return;
    let ignore = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/appointments/known-patient?phone=${encodeURIComponent(phone)}`);
        const data = await res.json();
        if (!ignore && res.ok) setPatient(data.patient ?? null);
      } catch {
        // A failed lookup only means nothing is prefilled.
      }
    }, LOOKUP_DELAY_MS);
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [phone, enabled]);
  return patient;
}

export function useAppointmentForm({ target, canOverbook, onSaved }: Options) {
  const { t, lang } = useTranslation();
  // Named askFirst: a bare confirm( reads as the browser box (tests/no-native-dialogs-guard.test.ts).
  const { confirm: askFirst, confirmDialog } = useConfirm();
  const zone = useBusinessTimeZone();
  const visit = target.mode === "edit" ? target.visit : null;
  const original = useMemo(() => {
    if (!visit) return null;
    const at = new Date(visit.appointmentDate);
    const email = visit.customerEmail && !isSyntheticEmail(visit.customerEmail) ? visit.customerEmail : "";
    return {
      productId: visit.productId ?? "",
      day: clinicDateKeyOf(at, zone),
      time: clinicTimeOf(at, zone),
      name: visit.customerName ?? "",
      age: visit.customerAge != null ? String(visit.customerAge) : "",
      companion: visit.companionName ?? "",
      email,
      modality: (visit.modality ?? "") as VisitModality | "",
      notes: visit.notes ?? "",
    };
  }, [visit, zone]);

  const prefill = target.mode === "create" ? target.prefill : undefined;
  const prefillPhone = prefill?.phone ? splitFullPhone(prefill.phone) : null;

  const [services, setServices] = useState<ServiceOption[] | null>(null);
  const [usesPets, setUsesPets] = useState(false);
  const [minorsPolicy, setMinorsPolicy] = useState<MinorsPolicy>("ALLOWED");
  const [productId, setProductId] = useState(original?.productId ?? prefill?.productId ?? "");
  const [day, setDay] = useState(original?.day ?? clinicDateKeyOf(new Date(), zone));
  const [time, setTime] = useState(original?.time ?? "");
  const [manualTime, setManualTime] = useState(false);
  const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  // First dial code: the country of the business zone (ticket #120).
  const [dial, setDial] = useState(() => prefillPhone?.dial ?? defaultDialCodeForZone(zone));
  const [phone, setPhone] = useState(prefillPhone?.local ?? "");
  const [name, setName] = useState(original?.name ?? "");
  const [nameTouched, setNameTouched] = useState(false);
  const [age, setAge] = useState(original?.age ?? "");
  // Adult who comes with a minor (#177): asked only under WITH_COMPANION; optional. Empty saves the visit with a notice;
  // a text must be a name, not a phrase such as "su mamá" (owner, 8-dic).
  const [companion, setCompanion] = useState(original?.companion ?? "");
  const [companionTouched, setCompanionTouched] = useState(false);
  const [email, setEmail] = useState(original?.email ?? "");
  const [modality, setModality] = useState<VisitModality | "">(original?.modality ?? "");
  const [notes, setNotes] = useState(original?.notes ?? "");
  const [alreadyConfirmed, setAlreadyConfirmed] = useState(false);
  // Staff records the patient's agreement to receive WhatsApp for this visit (strict consent). Unchecked by default.
  // The assistant books on the patient's behalf, so the patient's agreement is implied: the box starts ticked and
  // the assistant clears it when the patient declined.
  const [whatsappConsent, setWhatsappConsent] = useState(true);
  const [petName, setPetName] = useState("");
  const [petSpecies, setPetSpecies] = useState("dog");
  const [forOther, setForOther] = useState(false);
  const [requesterDial, setRequesterDial] = useState(() => defaultDialCodeForZone(zone));
  const [requesterPhone, setRequesterPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<FreeSlot[] | null>(null);
  const [canOverride, setCanOverride] = useState(false);

  const fullPhone = buildFullPhone(dial, phone);
  const fullRequester = buildFullPhone(requesterDial, requesterPhone);
  const known = useKnownPatient(fullPhone, target.mode === "create");
  const requester = useKnownPatient(fullRequester, target.mode === "create" && forOther);
  const service = services?.find((s) => s.id === productId) ?? null;
  const asksCompanion = minorsPolicy === "WITH_COMPANION" && isMinor(parseAge(age));
  // A warning while typing (#177); the visit is saved anyway.
  const minorsNotice = panelMinorsNotice({ policy: minorsPolicy, age: parseAge(age), companionName: companion });

  // Services once.
  useEffect(() => {
    fetch("/api/appointments/services")
      .then((r) => r.json())
      .then((d) => {
        setServices(Array.isArray(d.services) ? d.services : []);
        setUsesPets(Boolean(d.usesPets));
        if (d.minorsPolicy === "WITH_COMPANION" || d.minorsPolicy === "NOT_SERVED") setMinorsPolicy(d.minorsPolicy);
      })
      .catch(() => setServices([]));
  }, []);

  // An asked item that cannot be booked is not left half chosen.
  useEffect(() => {
    if (target.mode === "create" && services && productId && !services.some((s) => s.id === productId)) setProductId("");
  }, [services, productId, target.mode]);

  // A known patient fills the empty fields; nothing typed by hand is overwritten.
  useEffect(() => {
    if (!known) return;
    setName((v) => v || known.name || "");
    setAge((v) => v || (known.age != null ? String(known.age) : ""));
    setEmail((v) => v || known.email || "");
  }, [known]);

  // Free times of the chosen day; a visit being edited does not block its own slot.
  useEffect(() => {
    if (!productId || !day) {
      setSlots([]);
      return;
    }
    let ignore = false;
    setLoadingSlots(true);
    const exclude = visit ? `&exclude=${encodeURIComponent(visit.id)}` : "";
    fetch(`/api/appointments/availability?productId=${encodeURIComponent(productId)}&date=${day}${exclude}`)
      .then((r) => r.json())
      .then((d) => {
        if (!ignore) setSlots(markSlots(d.allSlots ?? [], d.availableSlots ?? []));
      })
      .catch(() => !ignore && setSlots([]))
      .finally(() => !ignore && setLoadingSlots(false));
    return () => {
      ignore = true;
    };
  }, [productId, day, visit]);

  const createBody = (at: string, override: boolean) => ({
    productId,
    appointmentDate: at,
    clientName: name,
    clientPhone: fullPhone,
    clientAge: age,
    companionName: asksCompanion ? companion : undefined,
    clientEmail: email,
    modality: service?.modalityMode === "ASK" ? modality : undefined,
    notes,
    alreadyConfirmed,
    whatsappConsent,
    override,
    // Booking for another person is off in the panel (ticket #113): the API refuses these fields.
    petName: usesPets ? petName : undefined,
    petSpecies: usesPets ? petSpecies : undefined,
  });

  // Only what changed, so an edit never touches fields nobody looked at.
  const editBody = (at: string, override: boolean): Record<string, unknown> | null => {
    if (!original || !visit) return null;
    const body: Record<string, unknown> = {};
    if (productId !== original.productId) body.productId = productId;
    if (new Date(at).getTime() !== new Date(visit.appointmentDate).getTime()) body.appointmentDate = at;
    if (name !== original.name) body.clientName = name;
    if (age !== original.age) body.clientAge = age;
    if (companion !== original.companion) body.companionName = companion;
    if (email !== original.email) body.clientEmail = email;
    if (modality !== original.modality) body.modality = modality;
    if (notes !== original.notes) body.notes = notes;
    if (Object.keys(body).length === 0) return null;
    return { ...body, override };
  };

  // A new visit, or an edit that changes the name, needs a first name and a surname (ticket #113). An older visit
  // edited without touching its name keeps the name it has.
  const nameNeedsCheck = !original || name !== original.name;
  const nameIssue = nameTouched && name.trim() !== "" && nameNeedsCheck && !isPlausibleFullName(name);
  // The companion is checked only when it would be saved and it changed: an older visit keeps the one it has.
  const companionText = cleanCompanionName(companion);
  const companionChanged = !original || companionText !== cleanCompanionName(original.companion);
  const companionWrong = asksCompanion && companionChanged && companionText !== null && !isPlausibleCompanionName(companionText);
  // Shown under the field once the person leaves it, like the name: not while the surname is still being typed.
  const companionIssue = companionTouched && companionWrong;

  const submit = async (options: { override?: boolean; slot?: FreeSlot } = {}) => {
    if (busy) return;
    const override = options.override ?? false;
    // Checked before the instant is built: an empty day or time would make clinicDateTime throw (RangeError).
    if (!options.slot && (!time || !day)) {
      setError(productId && day ? t.agenda.form.chooseTime : t.agenda.form.chooseService);
      return;
    }
    const at = options.slot ? options.slot.iso : clinicDateTime(day, time, zone);
    if (nameNeedsCheck && !isPlausibleFullName(name)) {
      setNameTouched(true);
      setError(t.apiErrors.full_name_required);
      return;
    }
    if (companionWrong) {
      setCompanionTouched(true);
      setError(t.apiErrors.companion_full_name_required);
      return;
    }
    const body = visit ? editBody(at, override) : createBody(at, override);
    if (!body) {
      setError(t.agenda.form.noChanges);
      return;
    }
    // D7: a new time sends the patient a WhatsApp, so it asks first (only a visit with a phone gets one).
    // A change of name, note or any other field saves without asking.
    if (visit && "appointmentDate" in body) {
      const when = visitWhen(new Date(at), localeFor(lang), zone);
      const question = visitQuestion(t, {
        action: "move",
        hasPhone: Boolean(visit.customerPhone?.trim()),
        time: when.time,
        date: when.dayKey !== original?.day ? when.day : null,
      });
      if (question && !(await askFirst(question))) return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(visit ? `/api/appointments/${visit.id}` : "/api/appointments", {
        method: visit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved(visit ? "updated" : "created", data.calendarSynced !== false);
        return;
      }
      if (REFUSED_WITH_TIMES.has(data.error)) {
        setAlternatives(Array.isArray(data.alternatives) ? data.alternatives : []);
        setCanOverride(canOverbook && !override);
      }
      setError(feedbackErrorText(t, data.error));
    } catch (failure) {
      setError(feedbackErrorText(t, failure));
    } finally {
      setBusy(false);
    }
  };

  const pickAlternative = (slot: FreeSlot) => {
    setDay(slot.date);
    setTime(slot.time);
    setManualTime(false);
    setAlternatives(null);
    setCanOverride(false);
    void submit({ slot });
  };

  const dismissRefusal = () => {
    setAlternatives(null);
    setCanOverride(false);
  };

  return {
    visit,
    services,
    service,
    usesPets,
    asksCompanion,
    minorsNotice,
    fields: { productId, day, time, manualTime, dial, phone, name, nameIssue, age, companion, companionIssue, email, modality, notes, alreadyConfirmed, whatsappConsent, petName, petSpecies, forOther, requesterDial, requesterPhone },
    set: {
      productId: (v: string) => {
        setProductId(v);
        setTime("");
      },
      day: (v: string) => {
        setDay(v);
        setTime("");
      },
      time: setTime,
      manualTime: setManualTime,
      dial: setDial,
      phone: setPhone,
      name: setName,
      nameTouched: () => setNameTouched(true),
      age: setAge,
      companion: setCompanion,
      companionTouched: () => setCompanionTouched(true),
      email: setEmail,
      modality: setModality,
      notes: setNotes,
      alreadyConfirmed: setAlreadyConfirmed,
      whatsappConsent: setWhatsappConsent,
      petName: setPetName,
      petSpecies: setPetSpecies,
      forOther: setForOther,
      requesterDial: setRequesterDial,
      requesterPhone: setRequesterPhone,
    },
    slots,
    loadingSlots,
    knownPatient: known,
    requesterName: requester?.name ?? null,
    busy,
    error,
    alternatives,
    canOverride,
    submit,
    pickAlternative,
    dismissRefusal,
    confirmDialog,
  };
}
