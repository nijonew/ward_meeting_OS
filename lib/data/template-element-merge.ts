export function missingTemplateElements<T extends { element_id: string }>(
  template: readonly T[],
  existing: readonly { element_id: string }[],
): T[] {
  const included = new Map<string, number>();
  for (const { element_id } of existing) included.set(element_id, (included.get(element_id) ?? 0) + 1);

  const missing: T[] = [];
  for (const row of template) {
    const matching = included.get(row.element_id) ?? 0;
    if (matching > 0) included.set(row.element_id, matching - 1);
    else missing.push(row);
  }
  return missing;
}
