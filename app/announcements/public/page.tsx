import { AppHeader } from "@/components/AppHeader";
import { getPublishedAnnouncements } from "@/lib/data/general-submissions";
import { AnnouncementList } from "@/components/announcements/AnnouncementList";

export default async function PublicAnnouncementsPage() {
  const announcements = await getPublishedAnnouncements();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-12 sm:px-8">
      <AppHeader tag="Announcements" />

      <section className="mt-4">
        <h1 className="rise-in font-display text-3xl leading-tight sm:text-4xl">Announcements</h1>
      </section>

      <AnnouncementList announcements={announcements} />
    </main>
  );
}
