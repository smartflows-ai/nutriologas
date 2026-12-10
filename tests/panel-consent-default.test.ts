import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The assistant books on the patient's behalf: the patient's WhatsApp agreement is implied, so the box in the
// panel form starts ticked (the assistant clears it when the patient declined). The web box stays unticked.
test("panel form: the WhatsApp permission box starts ticked", () => {
  const src = readFileSync("src/components/admin/appointments/useAppointmentForm.ts", "utf8");
  assert.match(src, /useState\(true\);\s*\r?\n\s*const \[whatsappConsent|const \[whatsappConsent, setWhatsappConsent\] = useState\(true\)/);
});

test("web booking: the permission box starts unticked (the customer ticks it)", () => {
  const src = readFileSync("src/components/shop/BookingFlow.tsx", "utf8");
  assert.match(src, /const \[waReminders, setWaReminders\] = useState\(false\)/);
});
