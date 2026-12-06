/**
 * The planner’s announcement picker offers published notices that
 * are still current and have no block in this meeting.
 *
 * ```ts
 * availableAnnouncementPulls([current, expired, alreadyPulled], [alreadyPulled.id], now)
 * // → [current]
 * ```
 *
 * A published weekly notice without an end date stays available after
 * its first occurrence. A notice already in another block of this
 * meeting is unavailable, even when the planner is editing a different
 * block. The driver supplies the current meeting's pull IDs. The model
 * evaluates expiration as an instant and compares the remaining options
 * in their source order.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { availableAnnouncementPulls } from "../lib/data/announcement-pull-pool";

const ids = ["a", "b", "c", "d"];
const now = { dateIso: "2026-12-06", timeIso: "10:30:00" };
const schedule = {
  undated: { recurrence: null, start_date: null, end_date: null, start_time: null, end_time: null },
  past: { recurrence: null, start_date: "2026-12-01", end_date: null, start_time: null, end_time: null },
  ongoing: { recurrence: "weekly", start_date: "2026-12-01", end_date: null, start_time: null, end_time: null },
  ending: { recurrence: "weekly", start_date: "2026-12-01", end_date: "2026-12-06", start_time: null, end_time: "10:29:00" },
  later: { recurrence: null, start_date: "2026-12-06", end_date: null, start_time: "10:30:00", end_time: null },
};
type Schedule = keyof typeof schedule;

oracleProperty({
  id: "sacrament-announcement-picker",
  owns: ["lib/data/announcement-pull-pool.ts#availableAnnouncementPulls"],
  law: {
    statement: "The picker maintains the source order of published notices that have not expired and are absent from every block of the meeting.",
    authority: "Ward OS automatic announcement pulls reuse notices across meetings, reserve each notice to one block per meeting, and hide expired notices.",
    limits: "The server supplies published notices and this meeting's pull IDs. The local PostgreSQL fixture covers trigger scoping and exclusions.",
  },
  histories: {
    arbitrary: fc.record({ choices: fc.array(fc.constantFrom<Schedule>("undated", "past", "ongoing", "ending", "later"), {
      minLength: ids.length, maxLength: ids.length,
    }), pulled: fc.shuffledSubarray(ids) }),
    fixedSeeds: [133], runs: 110,
    fixed: [{
      name: "published and pulled are separate checks",
      history: { choices: ["undated", "past", "ongoing", "later"], pulled: ["a"] },
    }],
  },
  model: ({ choices, pulled }) => choices.flatMap((choice, index) => {
    const id = ids[index];
    const event = schedule[choice];
    const lastDate = event.end_date ?? event.start_date;
    const endTime = event.end_time ?? event.start_time ?? "23:59:59";
    const expiry = !lastDate || (event.recurrence && !event.end_date) ? Infinity : Date.parse(`${lastDate}T${endTime}Z`);
    return !pulled.includes(id) && expiry >= Date.parse(`${now.dateIso}T${now.timeIso}Z`) ? [id] : [];
  }),
  driver: ({ choices, pulled }, observe) => {
    const options = availableAnnouncementPulls(choices.map((choice, index) => ({ id: ids[index], ...schedule[choice] })), pulled, now);
    observe("options", Array.isArray(options) ? options.map(({ id }) => id) : options);
  },
  calibrations: [{
    name: "offer an announcement already in a different block",
    history: { fixed: "published and pulled are separate checks" },
    law: "available announcements",
    driver: (_, observe) => observe("options", ["a", "c", "d"]),
  }],
  check: (_history, trace, expected) => differs("options", "available announcements", trace[0]?.value, expected) ?? pass,
});
