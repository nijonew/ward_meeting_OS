import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { readConductingRows } from "@/lib/data/conducting-read";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

export const getConductingScript = createServerFn({ method: "GET" })
  .validator((id: string) => typeof id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id) ? id : null)
  .handler(async ({ data: id }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    if (!id) return { status: "missing" } as const;

    const supabase = createSessionClient();
    const { user, profile } = await readSessionUser(supabase);
    if (!user) return { status: "signed-out" } as const;
    if (!hasFeature(profile, "sacrament_conducting")) return { status: "denied" } as const;

    const script = await readConductingRows(supabase, id);
    return script ? { status: "ready", script, canPlan: hasFeature(profile, "sacrament_planning") } as const : { status: "missing" } as const;
  });
