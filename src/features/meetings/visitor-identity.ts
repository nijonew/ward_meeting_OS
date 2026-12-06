export type VisitorIdentity = { personId: string | null; guestName: string | null };

export function normalizeVisitingIdentity({ personId, guestName }: VisitorIdentity): VisitorIdentity | null {
  const name = guestName?.trim() || null;
  if (personId) return name ? null : { personId, guestName: null };
  return name ? { personId: null, guestName: name } : null;
}
