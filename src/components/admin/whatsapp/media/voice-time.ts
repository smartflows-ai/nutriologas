// src/components/admin/whatsapp/media/voice-time.ts
// Ticket #250, rule 5: the time and bar maths of the voice note player. Pure, so it is tested without a browser.

/** A length the player can use: finite and above zero. Some recordings report Infinity until they end. */
function isUsableLength(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds > 0;
}

/** "0:12", "1:05", "62:05". Whole seconds, cut and never rounded up, so the clock never runs ahead of the sound. */
export function clockOf(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/** "0:12 / 0:45"; only the position while the length is not known yet. */
export function timeLabelOf(position: number, duration: number): string {
  return isUsableLength(duration) ? `${clockOf(position)} / ${clockOf(duration)}` : clockOf(position);
}

/** How far along the bar is, from 0 to 1. With no known length it rests at the start. */
export function fractionOf(position: number, duration: number): number {
  if (!isUsableLength(duration) || !Number.isFinite(position)) return 0;
  return Math.min(1, Math.max(0, position / duration));
}

/** The second a bar position points to. With no known length there is nothing to seek in. */
export function secondsAtFraction(fraction: number, duration: number): number {
  if (!isUsableLength(duration) || !Number.isFinite(fraction)) return 0;
  return Math.min(1, Math.max(0, fraction)) * duration;
}
