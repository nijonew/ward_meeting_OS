import { handleDailyMaintenance } from "@/lib/data/announcement-job.server";

export const dynamic = "force-dynamic";

export const GET = (request: Request) => handleDailyMaintenance(request, process.env.NEXT_PUBLIC_SUPABASE_URL);
