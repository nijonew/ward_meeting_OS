export interface WardEventRow {
  id: string;
  event_date: string;
  event_time: string | null;
  title: string;
  location: string | null;
  notes: string | null;
  status: string;
}
