import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { reorderProgram } from "../src/features/meetings/optimistic-program-order";

const ids = ["speaker", "music", "testimony"];
const program = ids.map((id) => ({ id, name: `Name for ${id}` }));

oracleProperty({
  id: "optimistic-teaching-order",
  owns: ["src/features/meetings/optimistic-program-order.ts#reorderProgram"],
  law: {
    statement: "A complete permutation changes the cached display order without changing any item. An incomplete or foreign order leaves the cache alone.",
    authority: "The Query reorder preview follows the same membership rule as the teaching program database edit.",
    limits: "Checks the preview transformation. Network failure and session transitions are handled by Query.",
  },
  histories: {
    arbitrary: fc.array(fc.constantFrom(...ids, "other-meeting"), { maxLength: 5 }),
    runs: 100,
    fixedSeeds: [122],
    fixed: [
      { name: "valid reorder", history: ["music", "speaker", "testimony"] },
      { name: "duplicate item", history: ["music", "speaker", "music"] },
      { name: "foreign item", history: ["music", "speaker", "other-meeting"] },
    ],
  },
  model: (order) => order.length === ids.length && ids.every((id) => order.includes(id))
    ? order.map((id) => ({ id, name: `Name for ${id}` }))
    : program,
  driver: (order, observe) => { observe("program", reorderProgram(program, order)); },
  check: (_history, trace, expected) => differs("program", "complete permutation", trace[0]?.value, expected) ?? pass,
});
