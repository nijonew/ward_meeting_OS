/**
 * A checked calling records the holder the admin saw when they first
 * edited it. This oracle owns the calling checklist’s saved draft.
 *
 * ```ts
 * recordCallingChange("member", { id: "a", current_holder_id: null }, true)
 * // → assign a to member, expecting a vacant calling
 * ```
 *
 * When a refresh fills a vacant calling during editing, the expected
 * holder stays vacant. Otherwise a later save could silently transfer
 * the calling away from the new holder. If the desired state is already
 * saved, there is no edit to submit.
 *
 * The model takes the first holder from a history of observations and
 * predicts a write only when the last observed state differs from the
 * requested checkbox. The driver sends each snapshot to the same
 * reducer the interface uses. The database fixture checks how stale
 * edits are rejected when they reach the server.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { recordCallingChange } from "../src/features/admin/calling-checklist";
import type { CallingChange } from "../src/features/admin/people-admin.shared";

type Snapshot = { holder: string | null; checked: boolean };

oracleProperty({
  id: "person-calling-draft",
  owns: ["src/features/admin/calling-checklist.ts#recordCallingChange"],
  law: {
    statement: "A checklist save contains only edits that differ from the roster, and each retained edit keeps the first holder it observed.",
    authority: "Ward OS Person Callings saves checked assignments and preserves concurrent reassignments.",
    limits: "The SQL fixture checks the write against the latest holder. This property owns the draft before save.",
  },
  histories: {
    arbitrary: fc.array(fc.record({ holder: fc.constantFrom<string | null>(null, "member", "other"), checked: fc.boolean() }),
      { minLength: 1, maxLength: 10 }),
    runs: 120,
    fixedSeeds: [129],
    fixed: [{
      name: "vacancy filled during edit",
      history: [{ holder: null, checked: true }, { holder: "other", checked: true }],
    }, {
      name: "return to saved selection",
      history: [{ holder: "member", checked: false }, { holder: "member", checked: true }],
    }],
  },
  model: (history: Snapshot[]) => {
    const last = history[history.length - 1];
    const changed = ({ holder, checked }: Snapshot) => checked ? holder !== "member" : holder === "member";
    if (!changed(last)) return null;
    const retained = history.slice(history.findLastIndex((snapshot) => !changed(snapshot)) + 1);
    return { id: "a", assign: last.checked, expected_holder_id: retained[0].holder };
  },
  driver: (history, observe) => {
    let draft: CallingChange | null = null;
    for (const { holder, checked } of history) {
      draft = recordCallingChange("member", { id: "a", current_holder_id: holder }, checked, draft ?? undefined);
    }
    observe("draft", draft);
  },
  calibrations: [{
    name: "a refresh replaces the original holder",
    history: { fixed: "vacancy filled during edit" },
    law: "calling checklist edit",
    driver: (_, observe) => observe("draft", { id: "a", assign: true, expected_holder_id: "other" }),
  }],
  check: (_history, trace, expected) => differs("draft", "calling checklist edit", trace[0]?.value, expected) ?? pass,
});
