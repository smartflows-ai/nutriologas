// src/lib/minors-booking.ts
// The answers bot/book gives the agent when the minors policy stops a booking (ticket #177). Pure, no I/O.
// The messages are for the agent, who says them in its own words: no provider name and no word of one kind of
// business ("la persona menor de edad", never "paciente"; in a veterinary business the age is the owner's).
import type { MinorsDecision, MinorsRuleNotice } from "@/lib/minors-policy";

type Refusal = Exclude<MinorsDecision, { kind: "book" }>;

export interface MinorsRefusal {
  status: 400 | 409;
  body: {
    success: false;
    error: "companion_required" | "companion_full_name_required" | "minors_not_served";
    message: string;
    handedOff?: boolean;
  };
}

const COMPANION_MESSAGE =
  "Quien va a la cita es menor de edad y debe venir con una persona mayor de edad durante toda la cita. Díselo y pide el nombre y apellido de la persona mayor de edad que acompañará; vuelve a agendar enviándolo en companionName. No uses el nombre del perfil de WhatsApp.";
const COMPANION_FULL_NAME_MESSAGE =
  "Falta el nombre real de la persona mayor de edad que acompañará: pide su nombre y apellido. Si quien escribe dice que acompaña (por ejemplo \"yo lo acompaño\"), pide el nombre y apellido de quien escribe. No lo inventes, no envíes una frase ni el nombre del perfil de WhatsApp; vuelve a agendar enviándolo en companionName.";
const NOT_SERVED_HANDED_OFF =
  "No agendes esta cita ni ofrezcas otro horario: el negocio no agenda citas para personas menores de edad. El equipo ya fue avisado: no llames a request_human_help; solo dile esto al cliente con tus palabras: que una persona del equipo lo atenderá en esta conversación.";
const NOT_SERVED_ALONE =
  "No agendes esta cita ni ofrezcas otro horario: el negocio no agenda citas para personas menores de edad. No prometas que una persona lo atenderá; explica con amabilidad que el negocio no atiende a personas menores de edad.";

/** The refusal for each decision that does not book. `handedOff`: the chat went to a person (not_served only). */
export function minorsRefusalBody(decision: Refusal, handedOff: boolean): MinorsRefusal {
  switch (decision.kind) {
    case "companion_required":
      return { status: 400, body: { success: false, error: "companion_required", message: COMPANION_MESSAGE } };
    case "companion_full_name_required":
      return { status: 400, body: { success: false, error: "companion_full_name_required", message: COMPANION_FULL_NAME_MESSAGE } };
    case "not_served":
      return {
        status: 409,
        body: { success: false, error: "minors_not_served", handedOff, message: handedOff ? NOT_SERVED_HANDED_OFF : NOT_SERVED_ALONE },
      };
  }
}

/** What bot/book adds to a successful booking made with no age under a policy (#247 rule 4). */
export interface BotRuleNotice {
  kind: MinorsRuleNotice;
  /** The rule in the business's language, ready to show to the patient. */
  text: string;
  /** For the agent. */
  message: string;
}

export function botRuleNotice(kind: MinorsRuleNotice, text: string): BotRuleNotice {
  return {
    kind,
    text,
    message: `La cita ya quedó agendada sin la edad. Dile al cliente, con tus palabras, esta regla del negocio: "${text}". No vuelvas a pedir la edad.`,
  };
}
