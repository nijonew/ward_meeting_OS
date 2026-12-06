import type { GrantEdit } from "./calling-grants.shared";

export function collectCallingGrantEdits(
  edits: Readonly<Record<string, boolean>>,
  current: ReadonlySet<string>,
): GrantEdit[] {
  return Object.entries(edits).flatMap(([id, enabled]) => current.has(id) === enabled ? [] : [{ id, enabled }]);
}
