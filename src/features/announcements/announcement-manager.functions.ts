import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { parseAnnouncementFormData, type AnnouncementRecord } from "@/lib/data/announcement-form";
import { hasFeature, readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";
import { isMeetingId } from "@/src/features/meetings/private-meeting.server";

const imageBucket = "announcement-images";
const maxImageBytes = 5 * 1024 * 1024;

async function announcementAccess() {
  setResponseHeader("Cache-Control", "private, no-store");
  const supabase = createSessionClient();
  return { supabase, ...await readSessionUser(supabase) };
}

async function removeOwnedImage(supabase: SupabaseClient, imageUrl: string | null) {
  if (!imageUrl) return;
  const storage = supabase.storage.from(imageBucket);
  const base = storage.getPublicUrl("").data.publicUrl;
  if (!imageUrl.startsWith(base)) return;
  const path = imageUrl.slice(base.length);
  if (!/^[\w.-]+$/.test(path) || path === "." || path === "..") return;
  await removeUploadedImage(storage, path);
}

async function removeUploadedImage(storage: ReturnType<SupabaseClient["storage"]["from"]>, path: string) {
  try {
    const { error } = await storage.remove([path]);
    if (error) console.error("Could not clean up announcement image.", error.message);
  } catch (error) {
    console.error("Could not clean up announcement image.", error);
  }
}

export const getAnnouncementEditor = createServerFn({ method: "GET" })
  .validator((id?: string) => id)
  .handler(async ({ data: id }) => {
    const { supabase, user, profile } = await announcementAccess();
    if (!user) return { status: "signed-out" } as const;
    if (!hasFeature(profile, id ? "announcement_management" : "announcement_adding")) return { status: "denied" } as const;
    if (!id) return { status: "ready", announcement: null } as const;
    if (!isMeetingId(id)) return { status: "missing" } as const;
    const { data, error } = await supabase.from("announcements")
      .select("id, title, body, organization, announcement_type, audience, where_announced, start_date, start_time, end_date, end_time, location, link_url, image_url, recurrence, recurrence_day_of_week, recurrence_nth_occurrence, recurrence_day_of_month, status")
      .eq("id", id).maybeSingle();
    if (error) throw new Error("Could not load this announcement.");
    return data ? { status: "ready", announcement: data as AnnouncementRecord } as const : { status: "missing" } as const;
  });

type AnnouncementResult = { success?: true; error?: string };

export const saveAnnouncement = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected an announcement form.");
    return form;
  })
  .handler(async ({ data: form }): Promise<AnnouncementResult> => {
    const { supabase, user, profile } = await announcementAccess();
    const id = form.get("announcement_id");
    if (id !== null && !isMeetingId(id)) return { error: "Invalid announcement." };
    if (!user || !hasFeature(profile, id ? "announcement_management" : "announcement_adding")) {
      return { error: "You don’t have permission to save this announcement." };
    }
    const fields = parseAnnouncementFormData(form);
    if ("error" in fields) return fields;

    const existing = id ? await supabase.from("announcements").select("image_url, status").eq("id", id).maybeSingle() : null;
    if (id && (existing?.error || !existing?.data)) return { error: "This announcement is unavailable." };
    const status = id ? String(form.get("status") ?? existing?.data?.status) : "published";
    if (!["published", "archived", "pending"].includes(status)) return { error: "Choose a valid status." };

    const currentImage = existing?.data?.image_url ?? null;
    const image = form.get("image");
    const storage = supabase.storage.from(imageBucket);
    let uploaded: { path: string; url: string } | null = null;
    if (image instanceof File && image.size > 0) {
      if (!/^image\/[\w.+-]+$/.test(image.type)) return { error: "Choose an image file." };
      if (image.size > maxImageBytes) return { error: "Choose an image no larger than 5 MB." };
      const ext = image.name.match(/\.([a-z0-9]{1,10})$/i)?.[1]?.toLowerCase() ?? "img";
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error } = await storage.upload(path, image, { contentType: image.type });
      if (error) return { error: "Could not upload the image." };
      uploaded = { path, url: storage.getPublicUrl(path).data.publicUrl };
    }

    const table = supabase.from("announcements");
    const patch = { ...fields, status, ...(uploaded ? { image_url: uploaded.url } : {}) };
    let write;
    if (id) {
      const update = table.update(patch).eq("id", id);
      write = uploaded ? (currentImage ? update.eq("image_url", currentImage) : update.is("image_url", null)) : update;
    } else {
      write = table.insert({
        ...patch,
        submitted_by_name: profile?.display_name || user.email || "(not given)",
        submitted_by_email: profile?.email || user.email || "",
      });
    }
    const { data, error } = await write.select("id").maybeSingle();
    if (error || !data) {
      if (uploaded && (!error || error.code)) await removeUploadedImage(storage, uploaded.path);
      return { error: "Could not save the announcement. Refresh before retrying if another editor changed it." };
    }
    if (uploaded) await removeOwnedImage(supabase, currentImage);
    return { success: true };
  });

export const getAnnouncementInbox = createServerFn({ method: "GET" }).handler(async () => {
  const { supabase, user, profile } = await announcementAccess();
  if (!user) return { status: "signed-out" } as const;
  if (!hasFeature(profile, "announcement_management")) return { status: "denied" } as const;
  const [announcements, agenda] = await Promise.all([
    supabase.from("announcements").select("id, title, body, status, organization, start_date, start_time, end_date, end_time, recurrence")
      .order("created_at", { ascending: false }),
    supabase.from("agenda_items").select("id, title, body, status").is("meeting_id", null).order("created_at", { ascending: false }),
  ]);
  if (announcements.error || agenda.error) throw new Error("Could not load submissions.");
  return { status: "ready", announcements: announcements.data, agenda: agenda.data } as const;
});

export type InboxUpdate = { kind: "announcement" | "agenda"; id: string; action: "published" | "archived" | "delete" };

export const updateAnnouncementInbox = createServerFn({ method: "POST" })
  .validator((input: InboxUpdate) => {
    if (!isMeetingId(input.id) || !["announcement", "agenda"].includes(input.kind)
      || !["published", "archived", "delete"].includes(input.action)
      || (input.action === "delete" && input.kind === "agenda")) throw new Error("Invalid submission update.");
    return input;
  })
  .handler(async ({ data: input }): Promise<AnnouncementResult> => {
    const { supabase, user, profile } = await announcementAccess();
    if (!user || !hasFeature(profile, "announcement_management")) return { error: "You can’t manage submissions." };
    if (input.action === "delete") {
      const { data, error } = await supabase.from("announcements").delete().eq("id", input.id).select("id, image_url").maybeSingle();
      if (error || !data) return { error: "Could not delete the announcement." };
      await removeOwnedImage(supabase, data.image_url);
      return { success: true };
    }
    const update = input.kind === "agenda"
      ? supabase.from("agenda_items").update({ status: input.action }).eq("id", input.id).is("meeting_id", null)
      : supabase.from("announcements").update({ status: input.action }).eq("id", input.id);
    const { data, error } = await update.select("id").maybeSingle();
    return error || !data ? { error: "Could not update the submission." } : { success: true };
  });
