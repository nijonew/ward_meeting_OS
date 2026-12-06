function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function calendarMonth(todayIso: string, y?: string | number, m?: string | number) {
  const [todayYear, todayMonth] = todayIso.split("-").map(Number);

  const requestedYear = Number(y);
  const requestedMonth = Number(m);
  const year = Number.isInteger(requestedYear) && requestedYear >= 100 && requestedYear <= 9998 ? requestedYear : todayYear;
  const month =
    Number.isInteger(requestedMonth) && requestedMonth >= 1 && requestedMonth <= 12 ? requestedMonth : todayMonth;

  // Full weeks only -- start on the Sunday on/before the 1st, end on
  // the Saturday on/after the month's own last day, so every month
  // renders 4-6 complete rows with no partial trailing week. Computed
  // before getCalendarItems now (2026-11-04), not after -- it needs
  // this same range to bound a recurring announcement's own expansion.
  const firstOfMonth = new Date(year, month - 1, 1);
  const lastOfMonth = new Date(year, month, 0);
  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(gridStart.getDate() - firstOfMonth.getDay());
  const gridEnd = new Date(lastOfMonth);
  gridEnd.setDate(gridEnd.getDate() + (6 - lastOfMonth.getDay()));
  const gridStartIso = `${gridStart.getFullYear()}-${pad(gridStart.getMonth() + 1)}-${pad(gridStart.getDate())}`;
  const gridEndIso = `${gridEnd.getFullYear()}-${pad(gridEnd.getMonth() + 1)}-${pad(gridEnd.getDate())}`;

  const days: { iso: string; day: number; inMonth: boolean; isToday: boolean }[] = [];
  const cursor = new Date(gridStart);
  while (cursor <= gridEnd) {
    const iso = `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(cursor.getDate())}`;
    days.push({
      iso,
      day: cursor.getDate(),
      inMonth: cursor.getMonth() === month - 1 && cursor.getFullYear() === year,
      isToday: iso === todayIso,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const isCurrentMonth = year === todayYear && month === todayMonth;

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });

  return {
    gridStartIso, gridEndIso, days, prevMonth, prevYear, nextMonth, nextYear, isCurrentMonth, monthLabel,
  };
}
