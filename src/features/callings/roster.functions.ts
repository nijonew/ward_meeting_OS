import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readCalling, readCallingRoster } from "@/lib/data/calling-roster";
import { CALLING_TITLE_PREFIXES } from "@/lib/data/calling-title-prefixes";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";
import { createSessionClient } from "@/src/supabase.server";

async function rosterAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  const { user, profile } = await readSessionUser(supabase);
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "callings_roster")) return { status: "forbidden" } as const;
  return { status: "ready", supabase, canPlanCallings: hasFeature(profile, "calling_planning") } as const;
}

export const getCallingRoster = createServerFn({ method: "GET" }).handler(async () => {
  const access = await rosterAccess();
  if (access.status !== "ready") return access;
  return { status: "ready", callings: await readCallingRoster(access.supabase) } as const;
});

export const getCalling = createServerFn({ method: "GET" })
  .validator((id: string) => id)
  .handler(async ({ data: id }) => {
    const access = await rosterAccess();
    if (access.status !== "ready") return access;
    return { status: "ready", canPlanCallings: access.canPlanCallings, calling: isMeetingId(id) ? await readCalling(access.supabase, id) : null } as const;
  });

export const addCalling = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Invalid calling.");
    return form;
  })
  .handler(async ({ data: form }) => {
    const access = await rosterAccess();
    if (access.status !== "ready") return { error: "Your account cannot manage callings." };
    const rawName = form.get("name");
    const prefix = form.get("title_prefix");
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name) return { error: "Enter a calling name." };
    const titlePrefix = CALLING_TITLE_PREFIXES.find(({ value }) => value === prefix)?.value ?? null;
    if (prefix && !titlePrefix) return { error: "Choose a valid title prefix." };
    const { error } = await access.supabase.from("callings").insert({ name, title_prefix: titlePrefix });
    if (error) return { error: "Could not add the calling." };
    return { success: true } as const;
  });
