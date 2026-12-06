import { createServerFn } from "@tanstack/react-start";
import { getSeasonTheme } from "@/lib/data/season-theme";
import { createPublicClient } from "./supabase.server";

export const getSiteDetails = createServerFn({ method: "GET" }).handler(async () => {
  const { data, error } = await createPublicClient()
    .from("ward_settings")
    .select("ward_name")
    .limit(1)
    .maybeSingle();

  if (error) throw new Error("Could not load ward settings.");
  const name = typeof data?.ward_name === "string" ? data.ward_name.trim() : "";
  return {
    wardName: name ? `${name} Ward` : "Ward OS",
    season: getSeasonTheme(),
  };
});
