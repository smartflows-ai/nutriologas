"use client";
// src/components/admin/appointments/useAppointmentForm.ts
// State and actions of the "Nueva cita" / "Editar cita" form of /admin/citas (ticket #103).
// The server re-checks everything; this hook only fills the form, loads the free times and reports errors.
// One action at a time: a double click never creates two visits.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "@/i18n";
import { withNoticeChoice } from "@/lib/move-notice-choice";
import { translateApiError } from "@/i18n/validation";
import { markSlots } from "@/lib/business-hours";
import { clinicDateKeyOf, clinicDateTime, clinicTimeOf } from "@/lib/clinic-time";
import { useBusinessTimeZone } from "@/components/shared/BusinessTimeZone";
import { isSyntheticEmail } from "@/lib/patient-intake";
import { ageToSend, readAge } from "@/lib/age-account";
import { cleanCompanionName, isMinor, isPlausibleCompanionName, panelMinorsNotice, type MinorsPolicy } from "@/lib/minors-policy";
import { patientKeyOf } from "@/lib/patient-key";
import { buildFullPhone, defaultDialCodeForZone, splitFullPhone } from "@/lib/phone";
import type { VisitPrefill } from "@/lib/chat-appointment";
import { isPlausibleFullName } from "@/lib/full-name";
import { tappedTimeOutcome } from "@/lib/agenda-tapped-time";
import type { AppointmentItem, FreeSlot, ServiceOption, VisitModality } from "./types";

export type FormTarget =
  /**
   * prefill: a new visit started from a WhatsApp chat (src/lib/chat-appointment.ts). slot: the day and time tapped on
   * the agenda calendar (#225); the time is checked like any other on save.
   */
  | { readonly mode: "create"; readonly prefill?: VisitPrefill; readonly slot?: { readonly day: string; readonly time: string } }
  | { readonly mode: "edit"; readonly visit: AppointmentItem };

const LOOKUP_DELAY_MS = 500;
export const REFUSED_WITH_TIMES = new Set(["slot_unavailable", "slot_calendar_busy", "slot_same_patient", "slot_space_full", "outside_business_hours"]);

interface Options {
  readonly target: FormTarget;
  /** Owner only: may save outside business hours or on top of another visit after confirming. */
  readonly canOverbook: boolean;
  /**
   * `calendarSynced: false` when a connected calendar could not be updated (the visit itself was saved). `note`
   * "calendar_changed": an imported visit moved, but its event had been changed in the calendar (plan v14).
   */
  readonly onSaved: (kind: "created" | "updated", calendarSynced: boolean, note?: "calendar_changed") => void;
}

function useKnownPatient(phone: string, enabled: boolean) {
  const [patient, setPatient] = useState<{ name: string | null; age: number | null; ageField: string; safeAge: number | null; email: string | null } | null>(null);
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
  const { t } = useTranslation();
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
      age: visit.customerBirthYear != null ? String(visit.customerBirthYear) : visit.customerAge != null ? String(visit.customerAge) : "",
      safeAge: visit.safeAge ?? null,
      companion: visit.companionName ?? "",
      email,
      modality: (visit.modality ?? "") as VisitModality | "",
      notes: visit.notes ?? "",
    };
  }, [visit, zone]);

  const prefill = target.mode === "create" ? target.prefill : undefined;
  const slot = target.mode === "create" ? target.slot : undefined;
  const prefillPhone = prefill?.phone ? splitFullPhone(prefill.phone) : null;

  const [services, setServices] = useState<ServiceOption[] | null>(null);
  const [usesPets, setUsesPets] = useState(false);
  // The business's modality (Tenant.serviceModes): the new-service panel asks it only when the business offers both.
  const [businessModes, setBusinessModes] = useState<"IN_PERSON" | "ONLINE" | "BOTH">("IN_PERSON");
  const [minorsPolicy, setMinorsPolicy] = useState<MinorsPolicy>("ALLOWED");
  const [productId, setProductId] = useState(original?.productId ?? prefill?.productId ?? "");
  const [day, setDay] = useState(original?.day ?? slot?.day ?? clinicDateKeyOf(new Date(), zone));
  const [time, setTime] = useState(original?.time ?? slot?.time ?? "");
  const [manualTime, setManualTime] = useState(false);
  // "Avisar al paciente por WhatsApp" (owner, 2026-12-20): checked on open; shown only on a new day or time of a visit
  // whose notice the server would try (moveNoticeAt).
  const [notifyPatient, setNotifyPatient] = useState(true);
  const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  // A time tapped on the calendar that the service does not offer that day (#225): said once, under the grid.
  const [tappedUnavailable, setTappedUnavailable] = useState<string | null>(null);
  const [tappedChecked, setTappedChecked] = useState(false);
  // Which service and day the loaded free times belong to: the tapped time is checked only against its own.
  const [slotsFor, setSlotsFor] = useState("");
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
  // The age or the year of birth, typed (#247): the minors rule reads the lowest age it can mean today.
  // A field the form filled from the record (a known patient, or the visit being edited) and nobody touched reads
  // as the record's age counted today, never as if it had been said today (rule 5).
  const filledAge = original ? original.age : known?.ageField ?? "";
  const filledSafeAge = original ? original.safeAge : known?.safeAge ?? null;
  const typedAge = readAge({ typed: age, filled: filledAge, filledSafeAge }, new Date(), zone);
  const asksCompanion = minorsPolicy === "WITH_COMPANION" && isMinor(typedAge);
  // A warning while typing (#177); the visit is saved anyway.
  const minorsNotice = panelMinorsNotice({ policy: minorsPolicy, age: typedAge, companionName: companion });

  // Services on open, and again after one is created from the form (plan v13, Part 5).
  const reloadServices = useCallback(
    () =>
      fetch("/api/appointments/services")
        .then((r) => r.json())
        .then((d) => {
          setServices(Array.isArray(d.services) ? d.services : []);
          setUsesPets(Boolean(d.usesPets));
          if (d.minorsPolicy === "WITH_COMPANION" || d.minorsPolicy === "NOT_SERVED") setMinorsPolicy(d.minorsPolicy);
          if (d.businessModes === "ONLINE" || d.businessModes === "BOTH") setBusinessModes(d.businessModes);
        })
        .catch(() => setServices((prev) => prev ?? [])),
    [],
  );
  useEffect(() => {
    void reloadServices();
  }, [reloadServices]);

  // An asked item that cannot be booked is not left half chosen.
  useEffect(() => {
    if (target.mode === "create" && services && productId && !services.some((s) => s.id === productId)) setProductId("");
  }, [services, productId, target.mode]);

  // A known patient fills the empty fields; nothing typed by hand is overwritten.
  useEffect(() => {
    if (!known) return;
    setName((v) => v || known.name || "");
    setAge((v) => v || known.ageField);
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
        if (ignore) return;
        setSlots(markSlots(d.allSlots ?? [], d.availableSlots ?? []));
        setSlotsFor(`${productId}|${day}`);
      })
      .catch(() => !ignore && setSlots([]))
      .finally(() => !ignore && setLoadingSlots(false));
    return () => {
      ignore = true;
    };
  }, [productId, day, visit]);

  // The tapped time meets the service's free times once (#225): chosen if free, kept as a typed time for the owner,
  // otherwise let go with a line, so the form never sends a time nobody can see.
  useEffect(() => {
    if (!slot || tappedChecked || !slot.time || day !== slot.day || time !== slot.time) return;
    if (slotsFor !== `${productId}|${day}`) return;
    setTappedChecked(true);
    const outcome = tappedTimeOutcome(slot.time, slots, canOverbook);
    if (outcome === "selected") return;
    setTappedUnavailable(slot.time);
    if (outcome === "manual") setManualTime(true);
    else setTime("");
  }, [slot, tappedChecked, slotsFor, productId, day, time, slots, canOverbook]);

  const createBody = (at: string, override: boolean) => ({
    productId,
    appointmentDate: at,
    clientName: name,
    clientPhone: fullPhone,
    clientAge: ageToSend({ typed: age, filled: filledAge }),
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

  const noticeTried = visit?.dragNotices?.whatsapp === true;
  // A new day or time on the form; back at the original time it hides again (arch).
  const timeChanged = time !== "" && (day !== original?.day || time !== original?.time);
  // Where the checkbox shows: beside the free times when a refusal offers them (picking one moves the visit even if
  // only the service changed, arch), otherwise under the time when it changed. Never for a new visit.
  const offersAlternatives = (alternatives?.length ?? 0) > 0;
  const moveNoticeAt: "time" | "refusal" | null =
    !original || !noticeTried ? null : offersAlternatives ? "refusal" : timeChanged ? "time" : null;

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
    // The choice goes only with a new time of a visit whose notice would be tried; a missing field means "avisa".
    const asked = body.appointmentDate !== undefined && noticeTried;
    return withNoticeChoice({ ...body, override }, notifyPatient || !asked);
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
        onSaved(visit ? "updated" : "created", data.calendarSynced !== false, data.calendarNote === "calendar_changed" ? "calendar_changed" : undefined);
        return;
      }
      if (REFUSED_WITH_TIMES.has(data.error)) {
        setAlternatives(Array.isArray(data.alternatives) ? data.alternatives : []);
        setCanOverride(canOverbook && !override);
      }
      setError(translateApiError(t, data.error) || t.agenda.toastUpdateError);
    } catch {
      setError(t.agenda.toastUpdateErrorNet);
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
    reloadServices,
    businessModes,
    usesPets,
    asksCompanion,
    minorsNotice,
    moveNoticeAt,
    fields: { notifyPatient, productId, day, time, manualTime, dial, phone, name, nameIssue, age, companion, companionIssue, email, modality, notes, alreadyConfirmed, whatsappConsent, petName, petSpecies, forOther, requesterDial, requesterPhone },
    set: {
      productId: (v: string) => {
        setProductId(v);
        // A time tapped on the calendar (#225) stays while its day stays, and meets the new service's free times again.
        const keepsTapped = Boolean(slot && day === slot.day);
        setTime(keepsTapped && slot ? slot.time : "");
        if (keepsTapped) {
          setTappedChecked(false);
          setTappedUnavailable(null);
          setManualTime(false);
        }
      },
      day: (v: string) => {
        setDay(v);
        setTime("");
        setTappedUnavailable(null);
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
      notifyPatient: setNotifyPatient,
      whatsappConsent: setWhatsappConsent,
      petName: setPetName,
      petSpecies: setPetSpecies,
      forOther: setForOther,
      requesterDial: setRequesterDial,
      requesterPhone: setRequesterPhone,
    },
    slots,
    loadingSlots,
    tappedUnavailable,
    knownPatient: known,
    requesterName: requester?.name ?? null,
    busy,
    error,
    alternatives,
    canOverride,
    submit,
    pickAlternative,
    dismissRefusal,
  };
}
