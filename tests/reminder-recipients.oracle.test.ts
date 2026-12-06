/**
 * A meeting reminder can only go to selected attendees with linked email
 * addresses. This oracle owns the recipient resolution at the send boundary.
 *
 * ```ts
 * resolveReminderRecipients(["a"], [{ id: "a", email: "a@example.test" }])
 * // → ["a@example.test"]
 * resolveReminderRecipients(["a", "removed"], [{ id: "a", email: "a@example.test" }])
 * // → null
 * ```
 *
 * One eligible attendee alongside an ineligible one still requires the
 * sender to check the list. Sending a partial selection would hide a
 * change in who can receive the reminder.
 *
 * The roster can have two people with the same address. For every
 * nonempty selection backed by current roster IDs, each distinct
 * selected address appears once. If any ID is absent, there is no send.
 * The model checks which requested IDs the roster covers, then collects
 * addresses from the roster. The tests compare the recipient set without
 * assuming a delivery order. SMTP and Supabase are covered by the Start
 * fixture. This oracle uses unique person IDs, as the roster does.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { resolveReminderRecipients } from "../lib/email/reminder-recipients";

const attendees = [
  { id: "a", email: "shared@example.test" },
  { id: "b", email: "shared@example.test" },
  { id: "c", email: "other@example.test" },
];
const inputs = fc.record({
  selected: fc.array(fc.constantFrom<string>("a", "b", "c", "removed"), { maxLength: 8 }),
  roster: fc.shuffledSubarray(attendees),
});

oracleProperty({
  id: "meeting-reminder-bcc",
  owns: ["lib/email/reminder-recipients.ts#resolveReminderRecipients"],
  law: {
    statement: "A meeting reminder resolves exactly the distinct addresses of its selected eligible attendees. An empty selection or any ineligible ID prevents the send.",
    authority: "Ward OS meeting reminder email requires recipients to be selected meeting attendees with a linked login that includes an email.",
    limits: "Covers roster results with unique person IDs and nonempty linked email addresses. The HTTP fixture checks permissions and SMTP.",
  },
  histories: {
    arbitrary: inputs,
    runs: 100,
    fixedSeeds: [95],
    fixed: [
      { name: "shared address", history: { selected: ["b", "a", "a", "c"], roster: attendees } },
      { name: "mixed selection", history: { selected: ["a", "removed"], roster: attendees } },
      { name: "empty selection", history: { selected: [], roster: attendees } },
    ],
  },
  model: ({ selected, roster }) => {
    const included = roster.filter(({ id }) => selected.includes(id));
    if (!selected.length || included.length !== new Set(selected).size) return null;
    return [...new Set(included.map(({ email }) => email))].sort();
  },
  driver: ({ selected, roster }, observe) => {
    const result = resolveReminderRecipients(selected, roster);
    observe("bcc", Array.isArray(result) ? result.sort() : result);
  },
  calibrations: [{
    name: "send to the eligible subset",
    law: "meeting reminder recipient set",
    history: { fixed: "mixed selection" },
    driver: (_history, observe) => { observe("bcc", ["shared@example.test"]); },
  }],
  check: (_history, trace, expected) => differs("bcc", "meeting reminder recipient set", trace[0]?.value, expected) ?? pass,
});
