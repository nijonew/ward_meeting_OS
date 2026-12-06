import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { removeUploadedImage } from "@/lib/storage/announcement-images";
import { readSessionUser } from "@/lib/supabase/session-user";
import { createSessionClient } from "@/src/supabase.server";

const screenshotTypes = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/webp", "webp"], ["image/gif", "gif"],
]);

export const submitFeedback = createServerFn({ method: "POST" })
  .validator((form: FormData) => {
    if (!(form instanceof FormData)) throw new Error("Expected a feedback form.");
    return form;
  })
  .handler(async ({ data: form }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const supabase = createSessionClient();
    const { user, profile } = await readSessionUser(supabase);
    if (!user) return { error: "Sign in to send feedback." };

    const type = form.get("type");
    if (type !== "bug" && type !== "suggestion") return { error: "Choose Bug or Suggestion." };
    const bodyField = form.get("body");
    const body = typeof bodyField === "string" ? bodyField.trim() : "";
    if (!body || body.length > 5000) return { error: "Enter a report of 1 to 5,000 characters." };

    const page = form.get("page_path");
    const pagePath = typeof page === "string" && page.startsWith("/") && !/^\/[/\\]/.test(page) &&
      !/[?#\\\x00-\x1f\x7f]/.test(page) && page.length <= 500 ? page : null;

    const image = form.get("image");
    const storage = supabase.storage.from("feedback-images");
    let path: string | undefined;
    if (image instanceof File && image.size > 0) {
      const extension = screenshotTypes.get(image.type);
      if (!extension || image.size > 5 * 1024 * 1024) {
        return { error: "Choose a PNG, JPEG, WebP, or GIF up to 5 MB." };
      }
      const key = `${crypto.randomUUID()}.${extension}`;
      const { error } = await storage.upload(key, image, { contentType: image.type });
      if (error) return { error: "Could not upload the screenshot. Try again." };
      path = key;
    }

    const { error } = await supabase.from("feedback").insert({
      type, body, page_path: pagePath,
      image_url: path ? storage.getPublicUrl(path).data.publicUrl : null,
      submitted_by_name: profile?.display_name || user.email || "(not given)",
      submitted_by_email: profile?.email || user.email || "",
      status: "new",
    });
    if (error) {
      if (path) await removeUploadedImage(storage, path);
      return { error: "Could not send feedback. Try again." };
    }
    return { success: true };
  });
