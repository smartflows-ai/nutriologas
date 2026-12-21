// src/lib/patients.ts
// Patient history: visits grouped by patientKey (normalized phone digits, see src/lib/patient-key.ts).
import { confirmationState, shownStatusOf } from "@/lib/confirmation-state";
import { prisma } from "@/lib/db";
import { carriedAge, firstWithAge, hasAgeData, NO_AGE, type StoredAge } from "@/lib/age-account";
import { isSyntheticEmail, type KnownPatient } from "@/lib/patient-intake";
import { splitVisitNotes } from "@/lib/visit-notes";

export interface PatientRow {
  patientKey: string;
  name: string | null;
  phone: string | null;
  visits: number;
  notes: number;
  lastVisit: Date | null;
  nextVisit: Date | null;
  // Pet names of this owner, comma separated. Only filled for pet verticals.
  pets: string | null;
}

/**
 * One row per patient of the tenant, newest activity first. `q` matches the name, or the phone digits.
 * Visits that were cancelled do not count as the last visit; only pending or confirmed ones count as the next.
 */
export async function listPatients(tenantId: string, q: string, page: number, pageSize: number, withPets = false) {
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  const offset = (page - 1) * pageSize;

  const rows = await prisma.$queryRaw<(PatientRow & { total: number })[]>`
    WITH visits AS (
      SELECT a."patientKey", a."customerName", a."customerPhone", a."appointmentDate", a."status"
      FROM "appointments" a
      WHERE a."tenantId" = ${tenantId} AND a."patientKey" IS NOT NULL AND a."deletedAt" IS NULL
    ),
    agg AS (
      SELECT
        v."patientKey",
        (ARRAY_AGG(v."customerName" ORDER BY v."appointmentDate" DESC)
          FILTER (WHERE v."customerName" IS NOT NULL AND v."customerName" <> ''))[1] AS "name",
        (ARRAY_AGG(v."customerPhone" ORDER BY v."appointmentDate" DESC)
          FILTER (WHERE v."customerPhone" IS NOT NULL))[1] AS "phone",
        COUNT(*)::int AS "visits",
        MAX(v."appointmentDate") AS "lastActivity",
        MAX(CASE WHEN v."appointmentDate" <= now() AND v."status" <> 'CANCELLED' THEN v."appointmentDate" END) AS "lastVisit",
        MIN(CASE WHEN v."appointmentDate" > now() AND v."status" IN ('PENDING', 'CONFIRMED') THEN v."appointmentDate" END) AS "nextVisit"
      FROM visits v
      GROUP BY v."patientKey"
    )
    SELECT
      g."patientKey", g."name", g."phone", g."visits", g."lastVisit", g."nextVisit",
      (SELECT COUNT(*)::int FROM "appointment_notes" n WHERE n."tenantId" = ${tenantId} AND n."patientKey" = g."patientKey") AS "notes",
      CASE WHEN ${withPets} THEN (
        SELECT string_agg(p."name", ', ' ORDER BY p."name") FROM "pets" p
        WHERE p."tenantId" = ${tenantId} AND p."patientKey" = g."patientKey"
      ) END AS "pets",
      COUNT(*) OVER()::int AS "total"
    FROM agg g
    WHERE ${term} = ''
      OR g."name" ILIKE ${"%" + term + "%"}
      OR (${digits} <> '' AND g."patientKey" LIKE ${"%" + digits + "%"})
      OR (${withPets} AND EXISTS (
        SELECT 1 FROM "pets" p
        WHERE p."tenantId" = ${tenantId} AND p."patientKey" = g."patientKey" AND p."name" ILIKE ${"%" + term + "%"}
      ))
    ORDER BY g."lastActivity" DESC
    LIMIT ${pageSize} OFFSET ${offset}
  `;

  const total = rows[0]?.total ?? 0;
  const patients: PatientRow[] = rows.map(({ total: _total, ...row }) => row);
  return { patients, total };
}

/** Every visit of one patient (newest first), each with its note, plus notes whose visit was deleted. */
export async function getPatientTimeline(
  tenantId: string,
  patientKey: string,
  options: { withPets?: boolean; petId?: string | null } = {},
) {
  const withPets = options.withPets ?? false;
  // The pet filter applies only to pet verticals; other businesses never see pets.
  const petFilter = withPets && options.petId ? { petId: options.petId } : {};
  const [appointments, notes, pets, deletedVisits] = await Promise.all([
    prisma.appointment.findMany({
      where: { tenantId, patientKey, deletedAt: null, ...petFilter },
      orderBy: { appointmentDate: "desc" },
      select: {
        id: true,
        appointmentDate: true,
        durationMinutes: true,
        status: true,
      customerConfirmedAt: true,
      confirmationRequestedAt: true,
      autoReleasedAt: true,
        notes: true,
        customerName: true,
        customerPhone: true,
        customerEmail: true,
        customerAge: true,
        customerBirthYear: true,
        customerAgeStatedOn: true,
        createdAt: true,
        modality: true,
        referredByKey: true,
        referredByName: true,
        product: { select: { name: true } },
        petId: true,
        pet: { select: { name: true } },
      },
    }),
    prisma.appointmentNote.findMany({
      where: { tenantId, patientKey },
      orderBy: { createdAt: "desc" },
      select: { id: true, appointmentId: true, body: true, authorName: true, createdAt: true, updatedAt: true },
    }),
    withPets
      ? prisma.pet.findMany({
          where: { tenantId, patientKey },
          orderBy: { name: "asc" },
          select: { id: true, name: true, species: true },
        })
      : Promise.resolve([]),
    // Only the ids: a deleted visit stays hidden, but its note is still shown (ticket #103, D3d).
    prisma.appointment.findMany({
      where: { tenantId, patientKey, deletedAt: { not: null } },
      select: { id: true },
    }),
  ]);

  // A deleted visit is hidden, but its note stays visible on its own ("Notas de visitas eliminadas", ticket #103).
  const { byVisit: noteByVisit, orphans: orphanNotes } = splitVisitNotes(notes, new Set(deletedVisits.map((v) => v.id)));
  const visits = appointments.map((a) => ({
    id: a.id,
    date: a.appointmentDate,
    durationMinutes: a.durationMinutes,
    // CONFIRMED only with a real confirmation, like the agenda.
    status: shownStatusOf(a),
    confirmation: confirmationState(a),
    service: a.product?.name ?? null,
    petId: a.petId,
    petName: a.pet?.name ?? null,
    reason: a.notes,
    modality: a.modality,
    note: noteByVisit.get(a.id) ?? null,
  }));

  const latest = appointments[0];
  const patient = {
    patientKey,
    name: appointments.find((a) => a.customerName)?.customerName ?? null,
    phone: appointments.find((a) => a.customerPhone)?.customerPhone ?? null,
    // Placeholder addresses (patients who gave no email) are not shown as emails.
    emails: Array.from(
      new Set(appointments.map((a) => a.customerEmail).filter((e): e is string => !!e && !isSyntheticEmail(e)))
    ),
    // Who recommended this patient: whoever booked their oldest visit that was made for them (visits are newest first).
    referredBy: (() => {
      const first = [...appointments].reverse().find((a) => a.referredByKey);
      return first ? { key: first.referredByKey as string, name: first.referredByName } : null;
    })(),
    // Latest age or year on record (visits are newest first); a later visit with none does not erase it (#247).
    age: firstWithAge(appointments)?.customerAge ?? null,
    ageFacts: ageFactsOf(firstWithAge(appointments)),
    lastSeenAt: latest?.appointmentDate ?? null,
  };

  return { patient, visits, orphanNotes, pets };
}

const AGE_SELECT = { customerAge: true, customerBirthYear: true, customerAgeStatedOn: true, createdAt: true } as const;

/** The age facts a new visit copies from a stored visit, or none. */
function ageFactsOf(
  row: { customerAge: number | null; customerBirthYear: number | null; customerAgeStatedOn: Date | null; createdAt: Date } | null,
): StoredAge {
  return row ? carriedAge(row) : NO_AGE;
}

/**
 * The patient behind a WhatsApp number, from their latest visit (any status), or null when the number has never
 * booked in this business. Name, email and age are copied forward on every booking, so the latest visit is the
 * current record. A placeholder email (patients who gave none) is reported as no email.
 */
export async function getKnownPatient(tenantId: string, patientKey: string | null): Promise<KnownPatient | null> {
  if (!patientKey) return null;
  const visit = await prisma.appointment.findFirst({
    where: { tenantId, patientKey, deletedAt: null },
    orderBy: { appointmentDate: "desc" },
    select: { customerName: true, customerEmail: true, ...AGE_SELECT },
  });
  if (!visit) return null;
  // The age is optional, so the latest visit may have none: the data comes from the newest visit that has any, and
  // a visit with no data never erases what the patient already said (#247).
  const ageVisit = hasAgeData(visit)
    ? visit
    : await prisma.appointment.findFirst({
        where: { tenantId, patientKey, deletedAt: null, OR: [{ customerAge: { not: null } }, { customerBirthYear: { not: null } }] },
        orderBy: { appointmentDate: "desc" },
        select: AGE_SELECT,
      });
  const stored = ageFactsOf(ageVisit);
  return {
    name: visit.customerName,
    email: visit.customerEmail && !isSyntheticEmail(visit.customerEmail) ? visit.customerEmail : null,
    age: ageVisit?.customerAge ?? null,
    // What a new visit copies: an age with no date is dated with the day its visit was created.
    stored,
  };
}
