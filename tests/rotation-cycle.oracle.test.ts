/**
 * A bulk fill follows the member order from the first meeting onward.
 * The next meeting created after the fill uses the next member in that
 * order. This oracle owns the assignment rows and continuation index
 * returned by planRotationCycle.
 *
 * ```ts
 * planRotationCycle(["m1", "m2", "m3"], ["a", "b"], "opening_prayer")
 * // → a, b, a for opening prayer, with b next
 * ```
 *
 * A partial cycle must leave its continuation position on the next
 * member, even when the fill has crossed several full cycles. A complete
 * cycle returns to the first member. Repeated person IDs occupy separate
 * positions when the same person holds two callings in the rotation.
 *
 * The model consumes members from a queue and moves each consumed entry
 * to the back. Histories include empty meeting lists, partial cycles,
 * complete cycles, singleton rotations, and repeated people. The check
 * compares the assignment records and the index together. Vacant
 * rotations are rejected before this planner runs. The SQL fixture
 * checks whether the write and position advance commit together.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { planRotationCycle } from "../lib/data/rotation-cycle";

const roles = ["opening_prayer", "spiritual_thought", "chorister"];
oracleProperty({
  id: "bulk-rotation-cycle",
  owns: ["lib/data/rotation-cycle.ts#planRotationCycle"],
  law: {
    statement: "An ordered bulk fill gives each meeting the next member starting from the first, then persists the position of the next member.",
    authority: "Ward OS Assignment Rotations bulk fill starts at the first rotation member and continues from the end for meetings created later.",
    limits: "Inputs are ordered to match the persisted rotations and date range, with at least one available member.",
  },
  histories: {
    arbitrary: fc.record({
      count: fc.nat({ max: 30 }),
      members: fc.array(fc.constantFrom("a", "b", "c", "d"), { minLength: 1, maxLength: 6 }),
      role: fc.constantFrom(...roles),
    }),
    runs: 120,
    fixedSeeds: [128],
    fixed: [
      { name: "two full cycles and another meeting", history: { count: 5, members: ["a", "b"], role: "opening_prayer" } },
      { name: "full cycle", history: { count: 2, members: ["a", "b"], role: "spiritual_thought" } },
      { name: "shared holder", history: { count: 3, members: ["a", "a", "b"], role: "chorister" } },
    ],
  },
  model: ({ count, members, role }) => {
    const queue = members.map((id, position) => ({ id, position }));
    const assignments = [];
    for (let index = 0; index < count; index++) {
      const member = queue.shift()!;
      assignments.push({ meeting_id: `m-${index}`, role, person_id: member.id });
      queue.push(member);
    }
    return { assignments, nextIndex: queue[0].position };
  },
  driver: ({ count, members, role }, observe) => {
    const meetingIds = Array.from({ length: count }, (_, index) => `m-${index}`);
    observe("plan", planRotationCycle(meetingIds, members, role));
  },
  calibrations: [{
    name: "reset the continuation position on every fill",
    history: { fixed: "two full cycles and another meeting" },
    law: "rotation cycle and continuation",
    corrupt: (trace) => trace.map((entry) => ({ ...entry, value: { ...(entry.value as object), nextIndex: 0 } })),
  }],
  check: (_history, trace, expected) => differs("plan", "rotation cycle and continuation", trace[0]?.value, expected) ?? pass,
});
