export function reorderProgram<T extends { id: string }>(program: T[], newOrder: string[]): T[] {
  if (newOrder.length !== program.length || new Set(newOrder).size !== program.length) return program;

  const byId = new Map(program.map((item) => [item.id, item]));
  const ordered: T[] = [];
  for (const id of newOrder) {
    const item = byId.get(id);
    if (!item) return program;
    ordered.push(item);
  }
  return ordered;
}
