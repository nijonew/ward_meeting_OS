import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";
import { readCadenceFields } from "../lib/data/cadence";
import { resolveForClass } from "../lib/data/class-activities-shared";
import { announcementOccurrenceDates, groupAndSortAnnouncements } from "../lib/data/announcement-schedule";
import { isAnnouncementExpired } from "../lib/data/announcement-expiry";
import { canManageReminder, formatReminderRecurrencePhrase, nextReminderOccurrence, reminderDisplayStatus, type Reminder } from "../lib/data/reminder-rules";
import { parseReminderFormData } from "../lib/data/reminder-form";
import { resolveWeeklyTargets, wednesdaysWithOccurrence } from "../lib/data/youth-schedule-rules";

const dayMs = 86_400_000;
const firstDay = Date.UTC(2024, 0, 1) / dayMs;
const dayIndex = fc.integer({ min: 0, max: 1000 });
const interval = fc.integer({ min: 0, max: 84 });

function utcDay(index: number) {
  return new Date((firstDay + index) * dayMs);
}

function iso(index: number) {
  return utcDay(index).toISOString().slice(0, 10);
}

function localDate(index: number) {
  const date = utcDay(index);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function calendarRange(start: number, length: number) {
  return Array.from({ length: length + 1 }, (_, index) => start + index);
}

oracleProperty({
  id: "youth-wednesday-position",
  owns: ["lib/data/youth-schedule-rules.ts#wednesdaysWithOccurrence"],
  law: {
    statement: "Every Wednesday in range keeps its ordinal within the whole month, even when the range begins partway through the month.",
    authority: "Youth weekly activity types are configured by first through fifth Wednesday.",
    limits: "Tests date selection, before database inserts or rotation-owner lookup.",
  },
  histories: {
    arbitrary: fc.record({ start: dayIndex, length: interval }),
    runs: 150,
    fixedSeeds: [121],
    fixed: [{ name: "start on the second Wednesday", history: { start: 9, length: 0 } }],
  },
  model: ({ start, length }) => calendarRange(start, length).filter((day) => utcDay(day).getUTCDay() === 3)
    .map((day) => ({ date: iso(day), nth: Math.ceil(utcDay(day).getUTCDate() / 7) })),
  driver: ({ start, length }, observe) => {
    observe("calendar", wednesdaysWithOccurrence(localDate(start), localDate(start + length)));
  },
  check: (_input, trace, expected) => differs("calendar", "full-month ordinal", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "youth-activity-combinations",
  owns: ["lib/data/youth-schedule-rules.ts#resolveWeeklyTargets"],
  law: {
    statement: "A joint activity from either group replaces separate combined activities. Otherwise each group decides independently.",
    authority: "Migration 121 and youth weekly activity configuration.",
    limits: "Tests the stored weekly settings, without database generation.",
  },
  histories: ["quorum", "combined_ym", "combined_ym_yw", ""].flatMap((ym) =>
    ["class", "combined_yw", "combined_ym_yw", ""].map((yw) => ({ ym, yw })),
  ),
  model: ({ ym, yw }) => {
    const choices = [ym, yw];
    if (choices.includes("combined_ym_yw")) return [{ key: "combined_ym_yw", groupName: "Combined YM/YW" }];
    return [
      { selected: ym === "combined_ym", key: "combined_ym", groupName: "Combined YM" },
      { selected: yw === "combined_yw", key: "combined_yw", groupName: "Combined YW" },
    ].filter(({ selected }) => selected).map(({ key, groupName }) => ({ key, groupName }));
  },
  driver: ({ ym, yw }, observe) => { observe("targets", resolveWeeklyTargets(ym, yw)); },
  check: (_input, trace, expected) => differs("targets", "weekly activity types", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "announcement-calendar-recurrence",
  owns: ["lib/data/announcement-schedule.ts#announcementOccurrenceDates"],
  law: {
    statement: "The calendar includes exactly the recurrence dates in the intersection of the series and visible ranges.",
    authority: "Ward calendar announcement recurrence workflow.",
    limits: "Valid recurrence fields and civil dates. Publication status is selected upstream.",
  },
  histories: {
    arbitrary: fc.record({
      start: dayIndex, length: interval, seriesStart: dayIndex, seriesLength: fc.option(interval),
      rule: fc.constantFrom("daily", "weekly", "monthly_nth_weekday", "monthly_date"),
      weekday: fc.integer({ min: 0, max: 6 }), nth: fc.integer({ min: 1, max: 5 }),
      monthDay: fc.integer({ min: 1, max: 31 }),
    }),
    runs: 220,
    fixedSeeds: [83],
  },
  model: (input) => calendarRange(input.start, input.length).filter((day) => {
    if (day < input.seriesStart || (input.seriesLength != null && day > input.seriesStart + input.seriesLength)) return false;
    const date = utcDay(day);
    if (input.rule === "daily") return true;
    if (input.rule === "monthly_date") return input.monthDay === date.getUTCDate();
    return input.weekday === date.getUTCDay() &&
      (input.rule === "weekly" || input.nth === Math.ceil(date.getUTCDate() / 7));
  }).map(iso),
  driver: (input, observe) => {
    observe("dates", announcementOccurrenceDates({
      start_date: iso(input.seriesStart),
      end_date: input.seriesLength == null ? null : iso(input.seriesStart + input.seriesLength),
      recurrence: input.rule, recurrence_day_of_week: input.weekday,
      recurrence_nth_occurrence: input.nth, recurrence_day_of_month: input.monthDay,
    }, iso(input.start), iso(input.start + input.length)));
  },
  check: (_input, trace, expected) => differs("dates", "announcement recurrence", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "announcement-expiry",
  owns: ["lib/data/announcement-expiry.ts#isAnnouncementExpired"],
  law: {
    statement: "A notice expires after its effective end date and time. Undated notices and recurring notices without an end date remain active.",
    authority: "Public announcements and automatic archive behavior.",
    limits: "Compares dates and times in the ward calendar.",
  },
  histories: {
    arbitrary: fc.record({
      recurrence: fc.constantFrom(null, "weekly"), start: fc.option(dayIndex), end: fc.option(dayIndex),
      startTime: fc.constantFrom(null, "08:00", "08:00:00", "18:00", "18:00:00"),
      endTime: fc.constantFrom(null, "08:00", "08:00:00", "18:00", "18:00:00"),
      now: dayIndex, clock: fc.constantFrom("17:59:59", "18:00", "18:00:00", "18:00:01"),
    }),
    runs: 150, fixedSeeds: [65],
    fixed: [
      { name: "minute precision at the deadline", history: { recurrence: null, start: 0, end: 0, startTime: "08:00", endTime: "18:00", now: 0, clock: "18:00:00" } },
      ...([
        { name: "one second before deadline", clock: "17:59:59" },
        { name: "same instant with a minute precision clock", clock: "18:00" },
        { name: "one second after deadline", clock: "18:00:01" },
      ] as const).map(({ name, clock }) => ({
        name, history: { recurrence: null, start: 0, end: 0, startTime: null, endTime: "18:00:00" as const, now: 0, clock },
      })),
      { name: "same day before end time", history: { recurrence: null, start: 0, end: 0, startTime: "08:00:00", endTime: "18:00:00", now: 0, clock: "18:00:00" } },
      { name: "same day without time", history: { recurrence: null, start: 0, end: null, startTime: null, endTime: null, now: 0, clock: "18:00:00" } },
      { name: "same day after end time", history: { recurrence: "weekly", start: 0, end: 1, startTime: "18:00:00", endTime: "08:00:00", now: 1, clock: "18:00:00" } },
    ],
  },
  model: ({ recurrence, start, end, startTime, endTime, now, clock }) => {
    const deadline = recurrence && end == null ? null : end ?? start;
    return deadline != null
      && Date.parse(`${iso(deadline)}T${endTime ?? startTime ?? "23:59:59"}Z`) < Date.parse(`${iso(now)}T${clock}Z`);
  },
  driver: ({ recurrence, start, end, startTime, endTime, now, clock }, observe) => {
    observe("expired", isAnnouncementExpired({
      recurrence, start_date: start == null ? null : iso(start), end_date: end == null ? null : iso(end),
      start_time: startTime, end_time: endTime,
    }, { dateIso: iso(now), timeIso: clock }));
  },
  check: (_input, trace, expected) => differs("expired", "announcement expiry", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "announcement-grouping",
  owns: ["lib/data/announcement-schedule.ts#groupAndSortAnnouncements"],
  law: {
    statement: "Each public announcement appears once under its normalized title. Dated announcements and groups come first, ordered by date. A group orders its same-day items by time.",
    authority: "Public announcements listing behavior.",
    limits: "Checks date and time ordering within groups and date ordering between groups.",
  },
  histories: {
    arbitrary: fc.array(fc.record({
      title: fc.constantFrom(" Choir ", "CHoIR", "Dinner", " dinner"),
      day: fc.option(fc.integer({ min: 0, max: 5 })),
      time: fc.constantFrom(null, "08:00:00", "18:00:00"),
    }), { maxLength: 15 }),
    runs: 150, fixedSeeds: [31],
  },
  model: (rows) => ["choir", "dinner"].flatMap((key) => {
    const items = rows.map((row, index) => ({ ...row, index }))
      .filter(({ title }) => title.trim().toLowerCase() === key)
      .sort((a, b) => (a.day ?? 6) - (b.day ?? 6) ||
        (a.day === null ? 0 : (a.time ?? "").localeCompare(b.time ?? "")));
    return items.length ? [{ key, items, firstDay: items[0].day ?? 6 }] : [];
  }).sort((a, b) => a.firstDay - b.firstDay || a.items[0].title.localeCompare(b.items[0].title))
    .map(({ items }) => items.map(({ index }) => index)),
  driver: (rows, observe) => {
    const actual = groupAndSortAnnouncements(rows.map(({ title, day, time }, index) => ({
      title, start_date: day == null ? null : iso(day), start_time: time, index,
    })));
    observe("groups", actual.map(({ items }) => items.map(({ index }) => index)));
  },
  check: (_input, trace, expected) => differs("groups", "group membership and order", trace[0]?.value, expected) ?? pass,
});

const reminder: Reminder = {
  id: "fixture", title: "Fixture reminder", body: null, scope: "personal", person_id: "owner",
  calling_id: null, created_by_person_id: "author", is_recurring: false, due_date: "2026-03-31",
  start_date: "2026-01-01", expiration_date: null, recurrence_type: null,
  recurrence_interval_weeks: null, recurrence_days_of_week: null, recurrence_nth_occurrence: null,
  recurrence_day_of_week: null, recurrence_day_of_month: null, recurrence_month: null,
  lead_time_value: null, lead_time_unit: null, status: "active",
};

oracleProperty({
  id: "reminder-edit-ownership",
  owns: ["lib/data/reminder-rules.ts#canManageReminder"],
  law: {
    statement: "Only the owner can manage a personal reminder. The creator and current calling holders can manage a calling reminder.",
    authority: "Personal and calling reminder edit workflow.",
    limits: "Checks the application decision for the current authenticated person and provided holdings.",
  },
  histories: ["owner", "author", "holder", "visitor"].flatMap((viewer) =>
    (["personal", "calling"] as const).map((scope) => ({ viewer, scope })),
  ),
  model: ({ viewer, scope }) => (scope === "personal" ? ["owner"] : ["author", "holder"]).includes(viewer),
  driver: ({ viewer, scope }, observe) => {
    observe("permission", canManageReminder({ ...reminder, scope, calling_id: scope === "calling" ? "clerk" : null },
      viewer, viewer === "holder" ? ["clerk"] : []));
  },
  check: (_input, trace, expected) => differs("permission", "edit ownership", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-month-lead-time",
  owns: ["lib/data/reminder-rules.ts#reminderDisplayStatus"],
  law: {
    statement: "A one-month lead starts on the same day of the previous month, or its last day if that month is shorter.",
    authority: "Reminder lead time is measured in calendar months.",
    limits: "Checks one-time reminders with a one-month lead.",
  },
  histories: [{ today: "2026-02-27", dueSoon: false }, { today: "2026-02-28", dueSoon: true }, { today: "2026-03-01", dueSoon: true }],
  model: ({ dueSoon }) => dueSoon ? "due_soon" : "upcoming",
  driver: ({ today }, observe) => {
    observe("status", reminderDisplayStatus({ ...reminder, lead_time_unit: "months", lead_time_value: 1 }, today).displayStatus);
  },
  check: (_input, trace, expected) => differs("status", "calendar-month lead time", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-leap-day",
  owns: ["lib/data/reminder-rules.ts#nextReminderOccurrence"],
  law: {
    statement: "A February 29 reminder advances to the next actual February 29 within its expiration date.",
    authority: "Reminder recurrence can be annual on a given date.",
    limits: "Checks valid annual leap-day schedules, including years between leap years.",
  },
  histories: [{ today: "2025-03-01", expires: null, next: "2028-02-29" }, {
    today: "2025-03-01", expires: "2028-02-28", next: null,
  }, { today: "2096-03-01", expires: null, next: "2104-02-29" }],
  model: ({ next }) => next,
  driver: ({ today, expires }, observe) => {
    observe("date", nextReminderOccurrence({
      ...reminder, start_date: "2024-02-29", expiration_date: expires, is_recurring: true,
      recurrence_type: "annual", recurrence_month: 2, recurrence_day_of_month: 29,
    }, today));
  },
  check: (_input, trace, expected) => differs("date", "next leap day", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "schedule-weekday-form-validation",
  owns: ["lib/data/cadence.ts#readCadenceFields"],
  law: {
    statement: "A weekly schedule saves only with a whole weekday from Sunday (0) to Saturday (6).",
    authority: "The schedule editor's weekday picker and the weekly scheduling contract.",
    limits: "Checks the weekly form, before any database write.",
  },
  histories: ["", " ", "0", "1", "6", "-1", "7", "2.5", "NaN", "Infinity"].map((weekday) => ({ weekday })),
  model: ({ weekday }) => /^(0|1|2|3|4|5|6)$/.test(weekday) ? Number(weekday) : null,
  driver: ({ weekday }, observe) => {
    const form = new FormData();
    form.set("cadence", "weekly");
    form.set("day_of_week", weekday);
    const result = readCadenceFields(form);
    observe("weekday", "error" in result ? null : result.day_of_week);
  },
  check: (_input, trace, expected) => differs("weekday", "valid weekday", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "youth-class-display-precedence",
  owns: ["lib/data/class-activities-shared.ts#resolveForClass"],
  law: {
    statement: "A class sees its own entry first, then the joint entry, then its own side's combined entry.",
    authority: "Upcoming youth activities and individual class grid precedence.",
    limits: "Checks one date and classes with known YM or YW membership.",
  },
  histories: ["Deacons", "Gatherers of Light"].flatMap((group) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((bits) => ({ group, bits })),
  ),
  model: ({ group, bits }) => {
    const genderGroup = group === "Deacons" ? "Combined YM" : "Combined YW";
    return [group, "Combined YM/YW", genderGroup].find((_, index) => (bits & (1 << index)) !== 0) ?? null;
  },
  driver: ({ group, bits }, observe) => {
    const rows = new Map<string, { group_name: string }>();
    if (bits & 1) rows.set(group, { group_name: group });
    if (bits & 2) rows.set("Combined YM/YW", { group_name: "Combined YM/YW" });
    if (bits & 4) {
      for (const group_name of ["Combined YM", "Combined YW"]) rows.set(group_name, { group_name });
    }
    observe("group", resolveForClass(rows, group)?.group_name ?? null);
  },
  check: (_input, trace, expected) => differs("group", "class precedence", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-one-time-status",
  owns: ["lib/data/reminder-rules.ts#reminderDisplayStatus"],
  law: {
    statement: "A one-time reminder is archived, overdue, upcoming, or due soon according to the due date and its day or week lead time.",
    authority: "Reminder status labels and one-time lead time controls.",
    limits: "Checks valid dates and positive lead times. Calendar months have their own law.",
  },
  histories: {
    arbitrary: fc.record({
      due: dayIndex, delta: fc.integer({ min: -40, max: 6 }),
      lead: fc.option(fc.integer({ min: 1, max: 8 })), unit: fc.constantFrom("days", "weeks"), archived: fc.boolean(),
    }),
    runs: 150, fixedSeeds: [120],
  },
  model: ({ due, delta, lead, unit, archived }) => {
    if (archived) return { nextOccurrence: null, displayStatus: "archived" };
    if (delta > 0) return { nextOccurrence: null, displayStatus: "overdue" };
    const warningDays = (lead ?? 0) * (unit === "weeks" ? 7 : 1);
    return { nextOccurrence: iso(due), displayStatus: -delta <= warningDays ? "due_soon" : "upcoming" };
  },
  driver: ({ due, delta, lead, unit, archived }, observe) => {
    observe("status", reminderDisplayStatus({
      ...reminder, due_date: iso(due), lead_time_value: lead, lead_time_unit: unit,
      status: archived ? "archived" : "active",
    }, iso(due + delta)));
  },
  check: (_input, trace, expected) => differs("status", "one-time state", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-weekly-phase",
  owns: ["lib/data/reminder-rules.ts#nextReminderOccurrence"],
  law: {
    statement: "A weekly reminder repeats on its selected weekdays in the weeks counted from its original start week, even when the next eligible week is more than two years away.",
    authority: "The reminder form accepts positive whole-week intervals and the recurrence contract anchors the cycle to the start date.",
    limits: "Models dates in the application's four-digit date range, with and without expiration.",
  },
  histories: [
    { weeks: 2, days: "1,5", today: "2024-01-02", expires: null, expected: "2024-01-05" },
    { weeks: 2, days: "5,1", today: "2024-01-06", expires: null, expected: "2024-01-15" },
    { weeks: 2, days: "1,5", today: "2024-01-08", expires: "2024-01-14", expected: null },
    { weeks: 2, days: "1,5", today: "2024-01-08", expires: "2024-01-15", expected: "2024-01-15" },
    { weeks: 156, days: "1", today: "2024-01-02", expires: null, expected: "2026-12-28" },
    { weeks: 2147483647, days: "1", today: "2024-01-02", expires: null, expected: null },
  ],
  model: ({ expected }) => expected,
  driver: ({ weeks, days, today, expires }, observe) => {
    observe("weekly date", nextReminderOccurrence({
      ...reminder, start_date: "2024-01-01", expiration_date: expires, is_recurring: true,
      recurrence_type: "weekly", recurrence_interval_weeks: weeks, recurrence_days_of_week: days,
    }, today));
  },
  check: (_input, trace, expected) => differs("weekly date", "weekly reminder phase", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-weekly-calendar-scan",
  owns: ["lib/data/reminder-rules.ts#nextReminderOccurrence"],
  law: {
    statement: "The first selected weekday in an eligible week is the next reminder date. No date before the series starts or after its expiration is eligible.",
    authority: "The weekly reminder contract anchors week intervals to the original start date and limits occurrences by expiration.",
    limits: "Generated schedules span up to five years between eligible weeks. The weekly phase oracle covers longer intervals.",
  },
  histories: {
    arbitrary: fc.record({
      start: dayIndex,
      delay: fc.integer({ min: -30, max: 1800 }),
      weeks: fc.integer({ min: 1, max: 260 }),
      weekdays: fc.shuffledSubarray([0, 1, 2, 3, 4, 5, 6], { minLength: 1 }),
      expiresAfter: fc.option(fc.integer({ min: 0, max: 2100 })),
    }),
    runs: 175,
    fixedSeeds: [94, 181],
  },
  model: ({ start, delay, weeks, weekdays, expiresAfter }) => {
    const observedDay = start + delay;
    const first = Math.max(start, observedDay);
    const end = expiresAfter === null ? first + 7 * weeks : start + expiresAfter;
    let weekStart = start;
    while (utcDay(weekStart).getUTCDay() !== 0) weekStart--;
    for (; weekStart <= end; weekStart += weeks * 7) {
      for (let offset = 0; offset < 7; offset++) {
        const day = weekStart + offset;
        if (day >= first && day <= end && weekdays.includes(utcDay(day).getUTCDay())) return iso(day);
      }
    }
    return null;
  },
  driver: ({ start, delay, weeks, weekdays, expiresAfter }, observe) => {
    try {
      observe("weekly date", nextReminderOccurrence({
        ...reminder, start_date: iso(start), expiration_date: expiresAfter === null ? null : iso(start + expiresAfter),
        is_recurring: true, recurrence_type: "weekly", recurrence_interval_weeks: weeks,
        recurrence_days_of_week: weekdays.join(","),
      }, iso(start + delay)));
    } catch (error) {
      observe("weekly date", { exception: error instanceof Error ? error.name : String(error) });
    }
  },
  check: (_input, trace, expected) => differs("weekly date", "first eligible weekday", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-daily-and-monthly-occurrences",
  owns: ["lib/data/reminder-rules.ts#nextReminderOccurrence"],
  law: {
    statement: "Daily reminders recur on every date. Monthly reminders recur only on the selected day of the month or occurrence of a weekday. The next occurrence is on or after the start and today, and on or before expiration.",
    authority: "The daily, monthly day, and monthly weekday choices in ReminderForm and the recurrence date contract in cadence.ts.",
    limits: "Uses valid saved recurrence fields. A selected day or weekday occurrence can be absent in some months.",
  },
  histories: {
    arbitrary: fc.record({
      start: dayIndex,
      delay: fc.integer({ min: -45, max: 400 }),
      until: fc.option(fc.integer({ min: 0, max: 600 })),
      pattern: fc.oneof(
        fc.record({ type: fc.constant("daily" as const) }),
        fc.record({ type: fc.constant("monthly_day_of_month" as const), day: fc.integer({ min: 1, max: 31 }) }),
        fc.record({ type: fc.constant("monthly_nth_weekday" as const), weekday: fc.integer({ min: 0, max: 6 }), nth: fc.integer({ min: 1, max: 5 }) }),
      ),
    }),
    fixed: [
      { name: "short months omit the 31st", history: { start: 0, delay: 31, until: null, pattern: { type: "monthly_day_of_month", day: 31 } } },
      { name: "months without a fifth Monday", history: { start: 0, delay: 30, until: null, pattern: { type: "monthly_nth_weekday", weekday: 1, nth: 5 } } },
      { name: "daily starts on the expiration date", history: { start: 10, delay: -5, until: 0, pattern: { type: "daily" } } },
      { name: "no days remain after expiration", history: { start: 10, delay: 6, until: 5, pattern: { type: "daily" } } },
    ],
    runs: 150,
    fixedSeeds: [47],
  },
  model: ({ start, delay, until, pattern }) => {
    const first = Math.max(start, start + delay);
    const last = until === null ? first + 366 : start + until;
    for (let index = first; index <= last; index++) {
      const day = utcDay(index);
      if (pattern.type === "daily" ||
          (pattern.type === "monthly_day_of_month" && day.getUTCDate() === pattern.day) ||
          (pattern.type === "monthly_nth_weekday" && day.getUTCDay() === pattern.weekday && Math.ceil(day.getUTCDate() / 7) === pattern.nth)) {
        return iso(index);
      }
    }
    return null;
  },
  driver: ({ start, delay, until, pattern }, observe) => {
    let occurrence: string | null;
    try {
      occurrence = nextReminderOccurrence({
        ...reminder, is_recurring: true, start_date: iso(start), expiration_date: until === null ? null : iso(start + until),
        recurrence_type: pattern.type,
        recurrence_day_of_month: pattern.type === "monthly_day_of_month" ? pattern.day : null,
        recurrence_day_of_week: pattern.type === "monthly_nth_weekday" ? pattern.weekday : null,
        recurrence_nth_occurrence: pattern.type === "monthly_nth_weekday" ? pattern.nth : null,
      }, iso(start + delay));
    } catch (error) {
      observe("occurrence", { exception: error instanceof Error ? error.name : String(error) });
      return;
    }
    observe("occurrence", occurrence);
  },
  check: (_input, trace, expected) => differs("occurrence", "daily and monthly date bounds", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-saved-weekday-fields",
  owns: ["lib/data/reminder-rules.ts#nextWeeklyReminder", "lib/data/reminder-rules.ts#formatReminderRecurrencePhrase"],
  law: {
    statement: "A saved weekly reminder only recurs on a numeric weekday from Sunday through Saturday. Missing or invalid weekday entries do not create an occurrence, and a missing interval keeps the default of one week.",
    authority: "The reminder form stores weekday values as comma-separated digits from 0 to 6 and defaults the interval to one week.",
    limits: "Covers malformed saved fields and the supported four-digit year boundary.",
  },
  histories: [
    { days: " ,5", weeks: 1, start: "2024-01-06", today: "2024-01-06", expected: "2024-01-12", label: "Weekly on Fridays" },
    { days: " ", weeks: 1, start: "2024-01-06", today: "2024-01-06", expected: null, label: null },
    { days: "7,-1,1.5", weeks: 1, start: "2024-01-01", today: "2024-01-02", expected: null, label: null },
    { days: null, weeks: 1, start: "2024-01-01", today: "2024-01-02", expected: null, label: null },
    { days: "1", weeks: 0, start: "2024-01-01", today: "2024-01-02", expected: null, label: null },
    { days: "0,6", weeks: null, start: "2024-01-01", today: "2024-01-07", expected: "2024-01-07", label: "Weekly on Sundays, Saturdays" },
    { days: "5", weeks: 1, start: "9999-12-30", today: "9999-12-31", expected: "9999-12-31", label: "Weekly on Fridays" },
    { days: "6", weeks: 1, start: "9999-12-30", today: "9999-12-31", expected: null, label: "Weekly on Saturdays" },
  ],
  model: ({ expected, label }) => ({ occurrence: expected, label }),
  driver: ({ days, weeks, start, today }, observe) => {
    let occurrence: string | null;
    const saved: Reminder = {
      ...reminder, start_date: start, is_recurring: true, recurrence_type: "weekly",
      recurrence_interval_weeks: weeks, recurrence_days_of_week: days,
    };
    try {
      occurrence = nextReminderOccurrence(saved, today);
    } catch (error) {
      observe("saved weekday", { exception: error instanceof Error ? error.name : String(error) });
      return;
    }
    observe("saved weekday", { occurrence, label: formatReminderRecurrencePhrase(saved) });
  },
  check: (_input, trace, expected) => differs("saved weekday", "saved weekly occurrence", trace[0]?.value, expected) ?? pass,
});

const annualMonthLengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

oracleProperty({
  id: "reminder-annual-dates-exist",
  owns: ["lib/data/reminder-form.ts#parseReminderFormData"],
  law: {
    statement: "An annual reminder can use any month and day that exists in at least one year, including February 29. A monthly reminder can use any day from 1 to 31.",
    authority: "Annual reminders are scheduled on a selected calendar date and only occur when that date exists.",
    limits: "Checks the form parser for valid integer month and day fields. Other form fields are valid.",
  },
  histories: [
    ...annualMonthLengths.flatMap((_, index) => [28, 29, 30, 31].map((day) =>
      ({ type: "annual", month: index + 1, day }))),
    { type: "monthly_day_of_month", month: 2, day: 31 },
  ],
  model: ({ type, month, day }) => type !== "annual" || day <= annualMonthLengths[month - 1],
  driver: ({ type, month, day }, observe) => {
    const fields = new FormData();
    for (const [key, value] of Object.entries({
      title: "Fixture reminder", scope: "personal", is_recurring: "on", start_date: "2026-01-01",
      recurrence_type: type, recurrence_month: String(month), recurrence_day_of_month: String(day),
    })) fields.set(key, value);
    observe("accepted", !("error" in parseReminderFormData(fields)));
  },
  check: (_input, trace, expected) => differs("accepted", "real annual date", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-long-lead-times",
  owns: ["lib/data/reminder-rules.ts#reminderDisplayStatus"],
  law: {
    statement: "A pending reminder is due soon once its lead window begins, including when the beginning is earlier than the application's date range.",
    authority: "The reminder form accepts positive whole lead times in days, weeks, or months.",
    limits: "Uses valid positive lead times and one-time due dates.",
  },
  histories: [
    ...(["days", "weeks", "months"] as const).map((unit) => ({ unit, lead: 2147483647, today: "2026-01-01", due: "2026-03-31" })),
    { unit: "months" as const, lead: 1, today: "0100-01-01", due: "0100-01-31" },
    { unit: "days" as const, lead: 1, today: "0100-01-01", due: "0100-01-01" },
  ],
  model: ({ due }) => ({ nextOccurrence: due, displayStatus: "due_soon" }),
  driver: ({ unit, lead, today, due }, observe) => {
    observe("status", reminderDisplayStatus({
      ...reminder, due_date: due, lead_time_unit: unit, lead_time_value: lead,
    }, today));
  },
  check: (_input, trace, expected) => differs("status", "lead window begins by today", trace[0]?.value, expected) ?? pass,
});

oracleProperty({
  id: "reminder-recurrence-labels",
  owns: ["lib/data/reminder-rules.ts#formatReminderRecurrencePhrase"],
  law: {
    statement: "A recurrence label names the saved schedule. A one-time reminder or an invalid stored schedule has no recurrence label.",
    authority: "The reminder list displays the schedule beside each reminder. Recurrence field values follow the reminder form.",
    limits: "Checks English labels for each recurrence pattern and invalid monthly or annual fields.",
  },
  histories: [
    { fields: { is_recurring: false }, label: null },
    { fields: { recurrence_type: "daily" }, label: "Daily" },
    { fields: { recurrence_type: "weekly", recurrence_interval_weeks: 2, recurrence_days_of_week: "5,1" }, label: "Every 2 weeks on Mondays, Fridays" },
    { fields: { recurrence_type: "monthly_nth_weekday", recurrence_nth_occurrence: 5, recurrence_day_of_week: 2 }, label: "Monthly on the 5th Tuesday" },
    { fields: { recurrence_type: "monthly_nth_weekday" }, label: "Monthly on the 1st Sunday" },
    { fields: { recurrence_type: "monthly_nth_weekday", recurrence_nth_occurrence: 6 }, label: null },
    { fields: { recurrence_type: "monthly_nth_weekday", recurrence_day_of_week: 8 }, label: null },
    { fields: { recurrence_type: "monthly_day_of_month", recurrence_day_of_month: 31 }, label: "Monthly on the 31st" },
    { fields: { recurrence_type: "monthly_day_of_month", recurrence_day_of_month: 32 }, label: null },
    { fields: { recurrence_type: "annual", recurrence_month: 2, recurrence_day_of_month: 29 }, label: "Annually on February 29th" },
    { fields: { recurrence_type: "annual", recurrence_month: 4, recurrence_day_of_month: 31 }, label: null },
    { fields: { recurrence_type: "annual", recurrence_month: 13 }, label: null },
    { fields: { recurrence_type: null }, label: null },
  ] satisfies { fields: Partial<Reminder>; label: string | null }[],
  model: ({ label }) => label,
  driver: ({ fields }, observe) => {
    observe("label", formatReminderRecurrencePhrase({ ...reminder, is_recurring: true, ...fields }));
  },
  check: (_input, trace, expected) => differs("label", "saved recurrence label", trace[0]?.value, expected) ?? pass,
});
