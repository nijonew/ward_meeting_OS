import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Calendar } from "@/components/calendar/Calendar";
import { getCalendarItems } from "@/lib/data/calendar";
import { calendarMonth } from "@/lib/data/calendar-month";
import { getMountainTimeNow } from "@/lib/data/timezone";
import { getSessionUser } from "@/lib/supabase/get-session-user";

export default async function CalendarPage({ searchParams }: {
  searchParams: Promise<{ y?: string; m?: string }>;
}) {
  const { y, m } = await searchParams;
  const calendar = calendarMonth(getMountainTimeNow().dateIso, y, m);
  const [items, { profile }] = await Promise.all([
    getCalendarItems(calendar.gridStartIso, calendar.gridEndIso),
    getSessionUser(),
  ]);
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="Calendar" />
      <Calendar calendar={calendar} items={items} isVerified={Boolean(profile?.isLinked)}
        monthLink={({ y, m }, label, className) => (
          <Link href={y && m ? `/calendar?y=${y}&m=${m}` : "/calendar"} prefetch={false} className={className}>{label}</Link>
        )}
        itemLink={(href, label) => <Link href={href} prefetch={false} className="hover:underline">{label}</Link>}
      />
    </main>
  );
}
