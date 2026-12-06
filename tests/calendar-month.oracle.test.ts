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
    let result: ReturnType<typeof calendarMonth> | undefined;
    try {
      result = calendarMonth(today, year, month);
    } catch (error) {
      observe("grid", { exception: error instanceof Error ? error.name : String(error) });
      return;
    }
    if (!result) {
      observe("grid", result);
      return;
    }
    const { gridStartIso, gridEndIso, days } = result;
    observe("grid", { gridStartIso, gridEndIso, days });
  },
  check: (_input, trace, expected) => differs("grid", "calendar dates and query range", trace[0]?.value, expected) ?? pass,
  calibrations: [{
    name: "a calendar exception fails the date grid law",
    law: "calendar dates and query range",
    history: { fixed: "four-digit year at lower bound" },
    driver: (_input, observe) => observe("grid", { exception: "TypeError" }),
  }],
});

oracleProperty({
  id: "calendar-month-neighbors",
  owns: ["lib/data/calendar-month.ts#calendarMonth", "lib/data/calendar-month.ts#isCalendarYear"],
  law: {
    statement: "Previous and next move exactly one month. An edge with no supported month has no destination.",
    authority: "The calendar route accepts years 100 through 9998, and its previous and next controls navigate within that range.",
    limits: "Covers the first and last months and year transitions within the supported range.",
  },
  histories: [100, 2026, 9998].flatMap((year) =>
    Array.from({ length: 12 }, (_, offset) => ({ year, month: offset + 1 }))),
  model: ({ year, month }) => {
    const neighbor = (delta: number) => {
      const date = new Date(Date.UTC(year, month - 1 + delta, 1));
      const y = date.getUTCFullYear();
      return y < 100 || y > 9998 ? null : { y, m: date.getUTCMonth() + 1 };
    };
    return { previous: neighbor(-1), next: neighbor(1) };
  },
  driver: ({ year, month }, observe) => {
    const { previous, next } = calendarMonth(today, year, month);
    observe("neighbors", { previous, next });
  },
  check: (_input, trace, expected) => differs("neighbors", "valid adjacent months", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "calendar-month-selection",
  owns: ["lib/data/calendar-month.ts#calendarMonth", "lib/data/calendar-month.ts#isCalendarYear"],
  law: {
    statement: "The calendar uses the current year or month when that part of the selection is missing or invalid. The heading names the displayed month and year, and Today is available whenever the displayed month differs from the current month.",
    authority: "The calendar search defaults, the month heading, and the Today link in Calendar.tsx.",
    limits: "Uses the Gregorian calendar and the app's English month headings. The supplied date fixes the current month.",
  },
  histories: [
    { label: "December 2026", isCurrent: true },
    { y: "2026", m: "12", label: "December 2026", isCurrent: true },
    { y: 2026, m: 1, label: "January 2026", isCurrent: false },
    { y: 2025, m: 12, label: "December 2025", isCurrent: false },
    { asOf: "2026-07-01", m: 12, label: "December 2026", isCurrent: false },
    { y: 2025, m: 0, label: "December 2025", isCurrent: false },
    { y: 2025, m: 13, label: "December 2025", isCurrent: false },
    { y: 2025, m: 1.5, label: "December 2025", isCurrent: false },
    { y: 99, m: 2, label: "February 2026", isCurrent: false },
    { y: 9999, m: 8, label: "August 2026", isCurrent: false },
    { y: "later", m: "soon", label: "December 2026", isCurrent: true },
    { y: 100, m: 1, label: "January 100", isCurrent: false },
    { y: 9998, m: 12, label: "December 9998", isCurrent: false },
  ],
  model: ({ label, isCurrent }) => ({ monthLabel: label, isCurrentMonth: isCurrent }),
  driver: ({ asOf = today, y, m }, observe) => {
    const { monthLabel, isCurrentMonth } = calendarMonth(asOf, y, m);
    observe("selection", { monthLabel, isCurrentMonth });
  },
  check: (_input, trace, expected) => differs("selection", "month heading and Today link", trace[0]?.value, expected) ?? pass,
});
