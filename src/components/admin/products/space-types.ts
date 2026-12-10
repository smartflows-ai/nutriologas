/** A shared space as the admin screens read it (`GET /api/spaces`). */
export interface SpaceOption {
  readonly id: string;
  readonly name: string;
  readonly places: number;
  /** Services that use it. */
  readonly services: number;
}
