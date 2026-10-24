/** ISO 8601 strings at API boundaries (CONVENTIONS.md section 1); server code keeps `Date`. */
export function toIso(date: Date): string {
  return date.toISOString();
}

export function toIsoOrNull(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}
