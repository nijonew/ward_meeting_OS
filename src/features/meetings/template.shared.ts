import { SPECIAL_FORMATS } from "@/lib/data/sacrament-constants";

export function isTemplateFormat(input: unknown): input is (typeof SPECIAL_FORMATS)[number]["value"] {
  return SPECIAL_FORMATS.some(({ value }) => value === input);
}

export function templateSearch(search: Record<string, unknown>) {
  return { type: typeof search.type === "string" ? search.type : undefined,
    format: isTemplateFormat(search.format) ? search.format : undefined };
}

export type TemplateScope = { meetingId: string } | { typeId: string; format: string | null };
export type TemplateEdit =
  | { action: "add"; elementId: string }
  | { action: "remove"; rowId: string }
  | { action: "slots"; rowId: string; count: number }
  | { action: "reorder"; expected: string[]; order: string[] }
  | { action: "publish" };
