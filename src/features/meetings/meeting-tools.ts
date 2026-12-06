import type { Feature } from "@/lib/supabase/session-user";

export const meetingTools = [
  { feature: "meeting_schedule", label: "Meeting schedule", to: "/meeting-schedule" },
  { feature: "meeting_cancellations", label: "Meeting cancellations", to: "/meeting-cancellations" },
  { feature: "rotations", label: "Assignment rotations", to: "/rotations" },
  { feature: "speaker_prayer_history", label: "Speaker and prayer history", to: "/speaker-prayer-history" },
  { feature: "sacrament_rabnm", label: "Recognitions and advancements", to: "/rabnm-planning" },
  { feature: "meeting_reminder_email", label: "Meeting reminder email", to: "/meeting-reminder-email" },
] as const satisfies readonly { feature: Feature; label: string; to: string }[];
