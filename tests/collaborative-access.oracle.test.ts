import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { collaborativeAccess } from "../lib/data/collaborative-access";

const flags = [false, true];

oracleProperty({
  id: "collaborative-meeting-notes-visibility",
  owns: ["lib/data/collaborative-access.ts#collaborativeAccess"],
  law: {
    statement: "People with meeting access can read archived notes. Before archival, only planners and authorized note takers can read or edit notes. Meetings at template stage are visible only to planners. Only planners can publish or archive agenda items, and agenda status is frozen once the meeting is archived.",
    authority: "Ward OS collaborative meeting viewing and note-taking rules.",
    limits: "Tests the meeting access decision after calling scopes have been resolved.",
  },
  histories: ["template", "planning", "archived"].flatMap((stage) =>
    flags.flatMap((canPlan) => flags.flatMap((canView) => flags.map((hasNotesGrant) => ({ stage, canPlan, canView, hasNotesGrant })))),
  ),
  model: ({ stage, canPlan, canView, hasNotesGrant }) => {
    if (canPlan) return { canRead: true, canEditNotes: true, canReadNotes: true, canChangeAgendaStatus: stage !== "archived" };
    if (!canView || stage === "template") return { canRead: false, canEditNotes: false, canReadNotes: false, canChangeAgendaStatus: false };
    return { canRead: true, canEditNotes: hasNotesGrant, canReadNotes: hasNotesGrant || stage === "archived", canChangeAgendaStatus: false };
  },
  driver: (input, observe) => { observe("access", collaborativeAccess(input)); },
  check: (_input, trace, expected) => differs("access", "collaborative visibility", trace[0]?.value, expected) ?? pass,
});
