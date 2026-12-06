import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { calendarMonth } from "../lib/data/calendar-month";

const today = "2026-12-06";
const oneDay = 86_400_000;

oracleProperty({
  id: "calendar-month-complete-weeks",
  owns: ["lib/data/calendar-month.ts#calendarMonth", "lib/data/calendar-month.ts#localDateIso", "lib/data/calendar-month.ts#pad"],
  law: {
    statement: "A visible calendar month contains every date from its first through its last day, padded to complete Sunday through Saturday weeks. Every date uses a four-digit ISO year, including dates in adjacent months.",
    authority: "The calendar month contract and the ISO range passed to the calendar's date queries.",
    limits: "Covers valid year and month selections accepted by the calendar route. It checks the date grid and query range.",
  },
  histories: {
    fixed: [
      { name: "four-digit year at lower bound", history: { year: 100, month: 1 } },
      { name: "year end at upper bound", history: { year: 9998, month: 12 } },
      { name: "leap February", history: { year: 2000, month: 2 } },
      { name: "today in the visible month", history: { year: 2026, month: 12 } },
    ],
    arbitrary: fc.record({ year: fc.integer({ min: 100, max: 9998 }), month: fc.integer({ min: 1, max: 12 }) }),
    runs: 100,
    fixedSeeds: [84],
  },
  model: ({ year, month }) => {
    const first = Date.UTC(year, month - 1, 1);
    const following = Date.UTC(year, month, 1);
    const days = [];
    for (let week = first - new Date(first).getUTCDay() * oneDay; week < following; week += 7 * oneDay) {
      for (let offset = 0; offset < 7; offset++) {
        const day = week + offset * oneDay;
        const iso = new Date(day).toISOString().slice(0, 10);
        days.push({ iso, day: Number(iso.slice(8)), inMonth: day >= first && day < following, isToday: iso === today });
      }
    }
    return { gridStartIso: days[0]?.iso, gridEndIso: days.at(-1)?.iso, days };
  },
  driver: ({ year, month }, observe) => {
    const { gridStartIso, gridEndIso, days } = calendarMonth(today, year, month);
    observe("grid", { gridStartIso, gridEndIso, days });
  },
  check: (_input, trace, expected) => differs("grid", "calendar dates and query range", trace[0]?.value, expected) ?? pass,
});
