/**
 * Applying a format to an existing meeting adds missing agenda
 * elements in template order and leaves the existing agenda alone.
 * This oracle owns the additions returned by missingTemplateElements.
 *
 * ```ts
 * missingTemplateElements([firstAnnouncements, hymn, secondAnnouncements],
 *   [firstAnnouncements]) // → [hymn, secondAnnouncements]
 * ```
 *
 * One existing announcement block can cover the first occurrence in a
 * template with two blocks. The second block still needs its own row.
 * Applying the same template again after adding missing rows returns no
 * further additions. The model compares each occurrence's position
 * among matching elements with the number already in the agenda.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { missingTemplateElements } from "../lib/data/template-element-merge";

const element = fc.constantFrom("announcements", "prayer", "music");

oracleProperty({
  id: "template-element-occurrences",
  owns: ["lib/data/template-element-merge.ts#missingTemplateElements"],
  law: {
    statement: "Applying a template adds each occurrence beyond what the meeting already has, in template order, and a retry adds nothing.",
    authority: "Ward OS format changes add missing agenda elements without discarding existing assignments, and each announcement block is independent.",
    limits: "This property tests the selected additions. The PostgreSQL tests check publishing, scoping, and rollback.",
  },
  histories: {
    arbitrary: fc.record({ template: fc.array(element, { maxLength: 14 }), existing: fc.array(element, { maxLength: 14 }) }),
    fixedSeeds: [131], runs: 100,
    fixed: [
      { name: "second announcement block", history: { template: ["announcements", "music", "announcements"], existing: ["announcements"] } },
      { name: "extra existing blocks", history: { template: ["announcements"], existing: ["announcements", "announcements", "music"] } },
    ],
  },
  model: ({ template, existing }) => ({
    additions: template.flatMap((key, index) => {
      const occurrence = template.slice(0, index + 1).filter((candidate) => candidate === key).length;
      return occurrence > existing.filter((candidate) => candidate === key).length ? [index] : [];
    }),
    retry: [],
  }),
  driver: ({ template, existing }, observe) => {
    const defaults = template.map((element_id, index) => ({ element_id, index }));
    const current = existing.map((element_id) => ({ element_id }));
    const additions = missingTemplateElements(defaults, current);
    if (!Array.isArray(additions)) {
      observe("merge", additions);
      return;
    }
    const retry = missingTemplateElements(defaults, [...current, ...additions]);
    observe("merge", { additions: additions.map(({ index }) => index), retry: retry?.map(({ index }) => index) });
  },
  calibrations: [{
    name: "one existing row covers every announcement block",
    history: { fixed: "second announcement block" },
    law: "additive template application",
    driver: (_, observe) => observe("merge", { additions: [1], retry: [] }),
  }],
  check: (_history, trace, expected) => differs("merge", "additive template application", trace[0]?.value, expected) ?? pass,
});
