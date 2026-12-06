export interface VisitingAuthorityRow {
  id: string;
  personId: string;
  guestName: string;
  /** Resolved display name -- the person's real name, or the guest
   *  name typed in, whichever applies. Empty for a freshly-added row
   *  with neither set yet. */
  displayName: string;
}
