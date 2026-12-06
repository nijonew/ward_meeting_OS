import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { relativeDates, weeklyDates } from "../lib/data/cadence";

const dayMs = 86_400_000;
const firstDay = Date.UTC(2024, 0, 1) / dayMs;

function localDay(day: number) {
  const utc = new Date(day * dayMs);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

function isoDay(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}

function weekday(day: number) {
  return new Date(day * dayMs).getUTCDay();
}

const ranges = {
  start: fc.integer({ min: firstDay, max: firstDay + 1460 }),
  length: fc.integer({ min: 0, max: 90 }),
  dayOfWeek: fc.integer({ min: 0, max: 6 }),
};

oracleProperty({
  id: "cadence-weekly-civil-dates",
  owns: ["lib/data/cadence.ts#weeklyDates"],
  law: {
    statement: "Each requested weekday in the inclusive range appears once under its local calendar date.",
    authority: "weeklyDates contract and recurring announcements in the ward calendar",
    limits: "Uses modern civil dates and valid weekdays.",
  },
  histories: {
    arbitrary: fc.record(ranges),
    runs: 100,
    fixedSeeds: [20261206],
    fixed: [{ name: "Sunday in December", history: { start: Date.UTC(2026, 11, 6) / dayMs, length: 7, dayOfWeek: 0 } }],
  },
  model: ({ start, length, dayOfWeek }) =>
    Array.from({ length: length + 1 }, (_, index) => start + index)
      .filter((day) => weekday(day) === dayOfWeek)
      .map(isoDay),
  driver: ({ start, length, dayOfWeek }, observe) => {
    observe("dates", weeklyDates(localDay(start), localDay(start + length), dayOfWeek));
  },
  check: (_history, trace, expected) => differs("dates", "weekly calendar dates", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "cadence-relative-shift",
  owns: ["lib/data/cadence.ts#relativeDates"],
  law: {
    statement: "A day is included exactly when reversing the offset lands on the requested weekday and its requested occurrence within a month.",
    authority: "relativeDates contract and the unrestricted signed day offset in CadenceFields",
    limits: "Checks signed offsets up to one year in either direction.",
  },
  work: { ratio: 1 },
  histories: {
    arbitrary: fc.record({
      ...ranges,
      nth: fc.integer({ min: 1, max: 5 }),
      offset: fc.integer({ min: -365, max: 365 }),
    }),
    runs: 150,
    fixedSeeds: [20261206],
    fixed: [{
      name: "Shift from October to December",
      history: { start: Date.UTC(2026, 11, 1) / dayMs, length: 30, dayOfWeek: 0, nth: 1, offset: 70 },
    }],
  },
  model: ({ start, length, dayOfWeek, nth, offset }) =>
    Array.from({ length: length + 1 }, (_, index) => start + index)
      .filter((day) => {
        const anchor = day - offset;
        const dayOfMonth = new Date(anchor * dayMs).getUTCDate();
        return weekday(anchor) === dayOfWeek && Math.ceil(dayOfMonth / 7) === nth;
      })
      .map(isoDay),
  driver: ({ start, length, dayOfWeek, nth, offset }, observe) => {
    observe("dates", relativeDates(localDay(start), localDay(start + length), dayOfWeek, nth, offset));
  },
  check: (_history, trace, expected) => differs("dates", "relative calendar dates", trace[0]?.value, expected) ?? pass,
});
