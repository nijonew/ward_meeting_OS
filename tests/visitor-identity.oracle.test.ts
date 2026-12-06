/**
 * A visiting authority is either a person on the roster or a guest
 * entered by name. This oracle owns the normalized identity sent to
 * the database.
 *
 * ```ts
 * normalizeVisitingIdentity({ personId: null, guestName: "  Visiting guest  " })
 * // → { personId: null, guestName: "Visiting guest" }
 * normalizeVisitingIdentity({ personId: "member", guestName: "Visiting guest" })
 * // → null
 * ```
 *
 * A blank guest entry can coexist with a selected person. A nonblank
 * guest entry and a selected person require the planner to choose one.
 * The model counts supplied identities after removing whitespace around
 * the guest name. The database fixture tests calling eligibility,
 * archive rules, and concurrent edits.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { normalizeVisitingIdentity } from "../src/features/meetings/visitor-identity";

oracleProperty({
  id: "visiting-authority-identity",
  owns: ["src/features/meetings/visitor-identity.ts#normalizeVisitingIdentity"],
  law: {
    statement: "A visiting authority has exactly one identity, and an entered guest name has no leading or trailing whitespace.",
    authority: "Ward OS Visiting Authorities allows a calling-restricted person or a write-in guest name.",
    limits: "The parser handles the choice between the two kinds of identity. PostgreSQL checks the current calling before assigning a person.",
  },
  histories: {
    arbitrary: fc.record({
      personId: fc.constantFrom<string | null>(null, "member"),
      guestName: fc.oneof(fc.constant(null), fc.constant("  "), fc.string({ maxLength: 40 })),
    }),
    fixedSeeds: [132], runs: 100,
    fixed: [
      { name: "conflicting inputs", history: { personId: "member", guestName: "Visitor" } },
      { name: "trimmed guest", history: { personId: null, guestName: "  Visitor  " } },
      { name: "empty form", history: { personId: null, guestName: " " } },
      { name: "member and blank guest", history: { personId: "member", guestName: "  " } },
    ],
  },
  model: ({ personId, guestName }) => {
    const entered = guestName?.trim() ?? "";
    const singleIdentity = Number(personId !== null) + Number(entered !== "") === 1;
    return singleIdentity ? { personId, guestName: entered || null } : null;
  },
  driver: (input, observe) => {
    try {
      observe("visitor", normalizeVisitingIdentity(input));
    } catch (error) {
      observe("visitor", { exception: error instanceof Error ? error.name : String(error) });
    }
  },
  calibrations: [{
    name: "discard a conflicting guest and save the member",
    history: { fixed: "conflicting inputs" },
    law: "one visiting identity",
    driver: (_, observe) => observe("visitor", { personId: "member", guestName: null }),
  }],
  check: (_input, trace, expected) => differs("visitor", "one visiting identity", trace[0]?.value, expected) ?? pass,
});
