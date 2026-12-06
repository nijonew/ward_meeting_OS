interface AnnouncementSchedule {
  recurrence: string | null;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
}

export function isAnnouncementExpired(
  schedule: AnnouncementSchedule,
  { dateIso, timeIso }: { dateIso: string; timeIso: string },
): boolean {
  if (schedule.recurrence && !schedule.end_date) return false;

  const date = schedule.end_date ?? schedule.start_date;
  if (!date || date > dateIso) return false;
  if (date < dateIso) return true;

  const time = schedule.end_time ?? schedule.start_time;
  if (time == null) return false;
  return withSeconds(time) < withSeconds(timeIso);
}

function withSeconds(time: string) {
  return time.length === 5 ? `${time}:00` : time;
}
