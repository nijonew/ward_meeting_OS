import type { RecurrenceFields } from "@/lib/data/announcement-schedule";

export interface PublicAnnouncement extends RecurrenceFields {
  id: string;
  title: string;
  body: string;
  start_date: string | null;
  start_time: string | null;
  end_date: string | null;
  end_time: string | null;
  location: string | null;
  link_url: string | null;
  image_url: string | null;
}
