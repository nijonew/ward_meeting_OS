/**
 * Saving either calling permission checklist changes only the grants
 * the admin edited. This oracle owns the submitted grant changes after
 * a fresh read of the current permissions.
 *
 * ```ts
 * collectCallingGrantEdits({ new: true }, new Set(["addedElsewhere"]))
 * // → [{ id: "new", enabled: true }]
 * ```
 *
 * A newly visible checkmark that another admin added is outside an
 * unrelated edit. A repeated save of an already applied change emits
 * nothing for that grant. The model starts with the refreshed set,
 * applies the local intent, and reports which saved permissions would
 * change. The compare step ignores wire ordering. Database grants,
 * transactions, and hidden catalog entries are checked with Postgres.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { collectCallingGrantEdits } from "../src/features/admin/calling-grant-draft";
import type { GrantEdit } from "../src/features/admin/calling-grants.shared";

const ids = ["a", "b", "c", "d"];
const ordered = (edits: GrantEdit[]) => edits.sort((a, b) => a.id.localeCompare(b.id));

oracleProperty({
  id: "calling-permission-draft",
  owns: ["src/features/admin/calling-grant-draft.ts#collectCallingGrantEdits"],
  law: {
    statement: "A permission checklist emits only intended changes that still differ from the refreshed grant set.",
    authority: "Ward OS Calling Features and Feature Callings edit the same grants, and saving one checklist changes only the grants edited there.",
    limits: "Tests the submitted grant changes. The database fixture checks that unrelated and hidden grants survive the write.",
  },
  histories: {
    arbitrary: fc.record({ edits: fc.dictionary(fc.constantFrom(...ids), fc.boolean()), current: fc.shuffledSubarray(ids) }),
    fixedSeeds: [130],
    runs: 100,
    fixed: [
      { name: "unrelated grant arrived", history: { edits: { a: true }, current: ["b"] } },
      { name: "already applied", history: { edits: { a: true, b: false }, current: ["a", "d"] } },
      { name: "add and remove", history: { edits: { a: false, b: true }, current: ["a", "d"] } },
    ],
  },
  model: ({ edits, current }) => {
    const after = new Set(current);
    for (const [id, enabled] of Object.entries(edits)) {
      if (enabled) after.add(id);
      else after.delete(id);
    }
    return ordered([
      ...current.filter((id) => !after.has(id)).map((id) => ({ id, enabled: false })),
      ...[...after].filter((id) => !current.includes(id)).map((id) => ({ id, enabled: true })),
    ]);
  },
  driver: ({ edits, current }, observe) => {
    const changes = collectCallingGrantEdits(edits, new Set(current));
    observe("changes", Array.isArray(changes) ? ordered(changes) : changes);
  },
  calibrations: [{
    name: "remove an unrelated grant",
    history: { fixed: "unrelated grant arrived" },
    law: "permission delta",
    driver: (_, observe) => observe("changes", [{ id: "a", enabled: true }, { id: "b", enabled: false }]),
  }],
  check: (_history, trace, expected) => differs("changes", "permission delta", trace[0]?.value, expected) ?? pass,
});
