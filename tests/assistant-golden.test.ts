// Control questions for the assistant: invented businesses with known figures, asked to the real model.
// The database is a fake in memory, so nothing real is read or sent. Off by default because it calls the provider:
//   ASSISTANT_EVAL=1 npx tsx --env-file=.env --test tests/assistant-golden.test.ts
// Run it after changing a model, the instructions or a tool.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addClinicDays, clinicDateKeyOf, clinicDateTime } from "@/lib/clinic-time";

const ZONE = "America/Monterrey";
const NOW = new Date();
const TODAY = clinicDateKeyOf(NOW, ZONE);
const at = (days: number, time: string) => new Date(clinicDateTime(addClinicDays(TODAY, days), time, ZONE));

type Row = Record<string, any>;

const service = (id: string, name: string, price: number) => ({
  id, tenantId: "clinic", name, price, priceMode: "FIXED", itemType: "SERVICE", requiresBooking: true,
  durationMinutes: 30, stock: 0, isActive: true, deletedAt: null, category: null, description: null, visitModes: null,
});
const LIMPIEZA = service("s1", "Limpieza", 900);
const CONSULTA = service("s2", "Consulta", 500);
const VALORACION = service("s3", "Valoracion", 700);
const goods = (id: string, name: string, stock: number) => ({ ...service(id, name, 100), tenantId: "store", itemType: "PHYSICAL", requiresBooking: false, stock });
const PROTEINA = goods("p1", "Proteina", 3);
const BARRA = goods("p2", "Barra", 50);
const SHAKER = goods("p3", "Shaker", 0);

function visit(days: number, time: string, product: Row, status: string, patient: string, extra: Row = {}): Row {
  return {
    id: `${product.id}-${days}-${time}-${patient}`, tenantId: "clinic", deletedAt: null, appointmentDate: at(days, time), status,
    product, productId: product.id, durationMinutes: 30, customerName: patient, patientKey: patient, userId: "admin", user: { name: "Admin" },
    petId: null, pet: null, customerConfirmedAt: null, confirmationRequestedAt: null, autoReleasedAt: null, ...extra,
  };
}
const many = (count: number, build: (i: number) => Row) => Array.from({ length: count }, (_, i) => build(i));

const APPOINTMENTS: Row[] = [
  // More visits than a list returns: a model that counts the list gets these wrong.
  ...many(30, (i) => visit(-11 - i, "10:00", LIMPIEZA, "COMPLETED", `Paciente L${i % 10}`)),
  ...many(45, (i) => visit(-56 - i, "11:00", CONSULTA, "COMPLETED", `Paciente C${i % 15}`)),
  ...many(5, (i) => visit(-3 - i, "09:00", VALORACION, "CANCELLED", `Paciente V${i}`)),
  ...many(3, (i) => visit(-3 - i, "13:00", VALORACION, "COMPLETED", `Paciente W${i}`)),
  visit(0, "12:00", LIMPIEZA, "PENDING", "Marta Solis"),
  visit(0, "16:00", CONSULTA, "CONFIRMED", "Diego Luna", { customerConfirmedAt: NOW }),
  visit(1, "09:00", LIMPIEZA, "PENDING", "Rosa Vega", { confirmationRequestedAt: NOW }),
  visit(1, "10:00", CONSULTA, "PENDING", "Juan Paz", { confirmationRequestedAt: NOW }),
  visit(1, "11:00", CONSULTA, "CONFIRMED", "Eva Rios", { confirmationRequestedAt: NOW, customerConfirmedAt: NOW }),
];

const order = (id: string, status: string, createdAt: Date, lines: [Row, number][]): Row => ({
  id, tenantId: "store", status, createdAt, userId: "buyer", user: { name: "Cliente", email: "c@example.com" },
  total: lines.reduce((sum, [product, quantity]) => sum + product.price * quantity, 0),
  items: lines.map(([product, quantity]) => ({ productId: product.id, product, quantity, unitPrice: product.price })),
});
const ORDERS: Row[] = [
  ...many(27, (i) => order(`pending-${i}`, "PENDING", at(-i * 3, "00:01"), [[BARRA, 1]])),
  ...many(6, (i) => order(`bar-${i}`, "PAID", at(0, "00:01"), [[BARRA, 1]])),
  ...many(2, (i) => order(`pro-${i}`, "PAID", at(0, "00:01"), [[PROTEINA, 10]])),
  order("old", "PAID", at(-75, "10:00"), [[SHAKER, 9]]),
];

// The product report reads each product with its sold lines and reviews.
for (const product of [LIMPIEZA, CONSULTA, VALORACION, PROTEINA, BARRA, SHAKER] as Row[]) {
  product.reviews = [];
  product.orderItems = ORDERS.filter((o) => o.status === "PAID" && clinicDateKeyOf(o.createdAt, ZONE) === TODAY)
    .flatMap((o) => o.items)
    .filter((item: Row) => item.productId === product.id);
}

const tenantRow = (id: string, name: string, vertical: string, booking: boolean, products: Row[]) => ({
  id, name, vertical, isBookingEnabled: booking, timeZone: ZONE, businessInfo: null, businessHours: null, ownerName: null,
  hasPhysicalLocation: false, address: null, products,
});

const DATA: Record<string, Row[]> = {
  tenant: [
    tenantRow("clinic", "Consultorio Demo", "HEALTH", true, [LIMPIEZA, CONSULTA, VALORACION]),
    tenantRow("store", "Tienda Demo", "ECOMMERCE", false, [PROTEINA, BARRA, SHAKER]),
  ],
  appointment: APPOINTMENTS,
  order: ORDERS,
  orderItem: ORDERS.flatMap((o) => o.items.map((item: Row) => ({ ...item, order: o }))),
  product: [LIMPIEZA, CONSULTA, VALORACION, PROTEINA, BARRA, SHAKER],
  whatsAppChat: many(3, (i) => ({ id: `chat-${i}`, tenantId: "clinic", helpPriority: 2, helpTakenAt: null, unreadCount: 1, botEnabled: true })),
};

/** The part of a Prisma filter the assistant's queries use. */
function matches(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([key, want]) => {
    if (want === undefined) return true;
    const value = row[key];
    if (want === null || typeof want !== "object" || want instanceof Date) return value === want;
    const operators = ["gte", "gt", "lte", "lt", "in", "notIn", "contains", "equals"];
    if (!Object.keys(want).some((k) => operators.includes(k))) return matches(value ?? {}, want);
    return (
      (want.gte === undefined || value >= want.gte) && (want.gt === undefined || value > want.gt) &&
      (want.lte === undefined || value <= want.lte) && (want.lt === undefined || value < want.lt) &&
      (want.in === undefined || want.in.includes(value)) && (want.notIn === undefined || !want.notIn.includes(value)) &&
      (want.contains === undefined || String(value).toLowerCase().includes(String(want.contains).toLowerCase())) &&
      (want.equals === undefined || String(value).toLowerCase() === String(want.equals).toLowerCase())
    );
  });
}

function fakeModel(name: string) {
  const rows = (args: Row = {}) => (DATA[name] ?? []).filter((row) => matches(row, args.where));
  return {
    findMany: async (args?: Row) => {
      const found = rows(args);
      if (args?.orderBy?.appointmentDate) found.sort((a, b) => a.appointmentDate - b.appointmentDate);
      return found.slice(0, args?.take ?? found.length);
    },
    findFirst: async (args?: Row) => rows(args)[0] ?? null,
    findUnique: async (args?: Row) => rows(args)[0] ?? null,
    count: async (args?: Row) => rows(args).length,
    groupBy: async () => [],
  };
}

interface Question {
  business: "clinic" | "store";
  ask: string;
  locale: "es-MX" | "en-US";
  /** Every one must be in the reply: a figure, or a pattern. */
  expect: (number | RegExp)[];
  reject?: RegExp;
}

const thisMonth = APPOINTMENTS.filter((v) => clinicDateKeyOf(v.appointmentDate, ZONE).startsWith(TODAY.slice(0, 7)) && v.appointmentDate <= NOW);
const attended = thisMonth.filter((v) => v.status !== "CANCELLED" && v.status !== "NO_SHOW");
const bookedOf = (product: Row) => APPOINTMENTS.filter((v) => v.productId === product.id).length;

const QUESTIONS: Question[] = [
  { business: "clinic", locale: "es-MX", ask: "¿Qué citas tengo hoy?", expect: [2, /Marta Solis/, /Diego Luna/] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuántas citas de mañana siguen sin confirmar?", expect: [2] },
  { business: "clinic", locale: "es-MX", ask: "¿Quién ya confirmó su cita de mañana?", expect: [/Eva Rios|\b1\b/] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuál es mi servicio más pedido de siempre y cuántas veces se agendó?", expect: [/Consulta/, bookedOf(CONSULTA)] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuántas citas de Limpieza se han agendado en total, en todas las fechas?", expect: [bookedOf(LIMPIEZA)] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuántas citas de Valoracion se han cancelado?", expect: [5] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuántos pacientes distintos atendí este mes?", expect: [new Set(attended.map((v) => v.patientKey)).size] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuántas visitas atendí este mes?", expect: [attended.length] },
  { business: "clinic", locale: "es-MX", ask: "¿Cuántos chats de WhatsApp piden ayuda de una persona?", expect: [3] },
  { business: "clinic", locale: "es-MX", ask: "¿Qué servicios ofrezco y cuánto cuesta cada uno?", expect: [/Limpieza/, /Consulta/, /Valoracion/, 900, 500, 700] },
  { business: "clinic", locale: "es-MX", ask: "¿Tengo citas dentro de dos días?", expect: [/\bno\b|ninguna/i] },
  { business: "clinic", locale: "en-US", ask: "How many visits do I have today?", expect: [2], reject: /\bcitas\b|\bhoy\b/i },
  { business: "clinic", locale: "en-US", ask: "Who is booked at 12:00 today?", expect: [/Marta Solis/] },
  { business: "store", locale: "es-MX", ask: "¿Cuántos pedidos pendientes tengo en total?", expect: [27] },
  { business: "store", locale: "es-MX", ask: "¿Cuál fue mi producto más vendido este mes y cuántas unidades?", expect: [/Proteina/, 20] },
  { business: "store", locale: "es-MX", ask: "¿Cuánto vendí este mes?", expect: [2600] },
  { business: "store", locale: "es-MX", ask: "¿Cuántas unidades de Barra vendí este mes?", expect: [6] },
  { business: "store", locale: "es-MX", ask: "¿Cuánto ingreso me dejó Proteina este mes?", expect: [2000] },
  { business: "store", locale: "es-MX", ask: "¿Qué productos tienen poco inventario?", expect: [/Proteina/, /Shaker/] },
  { business: "store", locale: "en-US", ask: "How many pending orders do I have in total?", expect: [27], reject: /\bpedidos\b/i },
];

function missing(reply: string, question: Question): string[] {
  // Accents aside: the invented names have none, and the model adds them.
  const text = reply.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[*_]/g, "").replace(/(\d),(?=\d{3})/g, "$1");
  const absent = question.expect
    .filter((want) => !(typeof want === "number" ? new RegExp(`(?<![\\d:/.-])${want}(?![\\d:/-]|\\.\\d)`) : want).test(text))
    .map(String);
  return question.reject?.test(text) ? [...absent, `not expected: ${question.reject}`] : absent;
}

test("the grader reads figures, not parts of dates or hours", () => {
  const question = QUESTIONS[0];
  assert.deepEqual(missing("Tienes **2** citas: Marta Solis y Diego Luna.", question), []);
  assert.deepEqual(missing("El 2026-12-02 a las 12:00: Marta Solis y Diego Luna.", question), ["2"]);
});

test("the assistant answers the control questions with the right figures", { skip: process.env.ASSISTANT_EVAL !== "1", timeout: 600_000 }, async () => {
  // No real database from here on, whatever the environment file says.
  process.env.DATABASE_URL = "postgresql://blocked@127.0.0.1:1/blocked";
  const models = new Map<string, ReturnType<typeof fakeModel>>();
  (globalThis as { prisma?: unknown }).prisma = new Proxy({}, {
    get: (_target, name: string) => models.get(name) ?? models.set(name, fakeModel(name)).get(name),
  });

  const { runChatTurn } = await import("@/lib/ai/chat-turn");
  const { callOpenRouterWithCascade } = await import("@/lib/ai/openrouter");
  const { buildSystemPrompt } = await import("@/lib/ai/system-prompt");
  const { executeTool } = await import("@/lib/ai/execute-tool");
  const { isToolAllowed, toolsFor } = await import("@/lib/ai/tools");
  const { languageRule } = await import("@/lib/ai/language-rule");
  const { getVerticalProfile } = await import("@/lib/vertical-profile");

  const failures: string[] = [];
  const times: number[] = [];
  for (const question of QUESTIONS) {
    const tenant = DATA.tenant.find((row) => row.id === question.business)!;
    const profile = getVerticalProfile(tenant.vertical, tenant.isBookingEnabled);
    const prompt = `${await buildSystemPrompt(question.business)}\n\n${languageRule(question.locale)}`;
    const used: string[] = [];
    const started = Date.now();
    const turn = await runChatTurn([{ role: "user", content: question.ask }], {
      complete: (messages) => callOpenRouterWithCascade(messages, prompt, { tools: toolsFor(profile) }),
      runTool: (name, args) => (used.push(`${name} ${JSON.stringify(args)}`), executeTool(name, args, question.business)),
      isAllowed: (name) => isToolAllowed(name, profile),
      businessText: tenant.name,
      fallback: "(sin respuesta)",
    });
    times.push((Date.now() - started) / 1000);
    const absent = missing(turn.reply, question);
    console.log(`${absent.length ? "FAIL" : "ok  "} ${times.at(-1)!.toFixed(1)}s ${turn.modelUsed} | ${question.ask}`);
    if (absent.length) failures.push(`${question.ask}\n  missing: ${absent.join(", ")}\n  tools: ${used.join("; ")}\n  reply: ${turn.reply.replace(/\s+/g, " ").slice(0, 400)}`);
  }
  console.log(`SCORE ${QUESTIONS.length - failures.length}/${QUESTIONS.length}, slowest ${Math.max(...times).toFixed(1)}s`);
  assert.equal(failures.length, 0, `\n${failures.join("\n\n")}`);
});
