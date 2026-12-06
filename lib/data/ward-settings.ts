export const WARD_BUSINESS_SECTION_KEYS = [
  "release",
  "new_calling",
  "recognition",
  "advancement",
  "baptism",
  "new_member",
  "baby_blessing",
] as const;

export type WardBusinessSectionKey = (typeof WARD_BUSINESS_SECTION_KEYS)[number];

const RABNM_SPLIT_KEYS: WardBusinessSectionKey[] = [
  "recognition",
  "advancement",
  "baptism",
  "new_member",
  "baby_blessing",
];

export function normalizeWardBusinessSectionOrder(
  stored: string[] | null | undefined
): WardBusinessSectionKey[] {
  const valid = new Set<string>(WARD_BUSINESS_SECTION_KEYS);
  const expanded = (stored ?? []).flatMap((k) => (k === "rabnm" ? RABNM_SPLIT_KEYS : [k]));
  const kept = expanded.filter((k): k is WardBusinessSectionKey => valid.has(k));
  const missing = WARD_BUSINESS_SECTION_KEYS.filter((k) => !kept.includes(k));
  return [...kept, ...missing];
}
