export function resolveReminderRecipients(
  selectedIds: readonly string[],
  eligible: readonly { id: string; email: string }[],
): string[] | null {
  if (!selectedIds.length) return null;
  const emailById = new Map(eligible.map(({ id, email }) => [id, email]));
  const bcc = new Set<string>();
  for (const id of selectedIds) {
    const email = emailById.get(id);
    if (!email) return null;
    bcc.add(email);
  }
  return [...bcc];
}
