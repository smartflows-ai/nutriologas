// Which waiting message to show, by how long the answer has taken. The last one says it is slow.
export const THINKING_STEPS = [
  { key: "reading", after: 0 },
  { key: "querying", after: 2_500 },
  { key: "connecting", after: 5_000 },
  { key: "writing", after: 8_000 },
  { key: "reviewing", after: 11_000 },
  { key: "polishing", after: 14_000 },
  { key: "slow", after: 20_000 },
] as const;

export function thinkingStep(elapsedMs: number): number {
  return THINKING_STEPS.reduce((current, step, index) => (elapsedMs >= step.after ? index : current), 0);
}
