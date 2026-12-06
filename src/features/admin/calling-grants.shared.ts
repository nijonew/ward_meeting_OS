export const callingGrantTools = [
  { to: "/admin/calling-features", label: "Features by calling" },
  { to: "/admin/feature-callings", label: "Callings by feature" },
] as const;

const categoryOrder = [
  "Sacrament Meeting", "Bishopric Meeting", "Ward Council", "Youth Council", "Tools", "Teaching Schedules", "Table Admin",
];

export function groupCallingGrantFeatures(features: { key: string; label: string; category: string }[]) {
  const groups = new Map<string, { id: string; name: string }[]>();
  for (const { key, label, category } of features) {
    const items = groups.get(category) ?? [];
    items.push({ id: key, name: label });
    groups.set(category, items);
  }
  const categories = [...new Set([...categoryOrder, ...groups.keys()])];
  return categories.flatMap((name) => {
    const options = groups.get(name);
    return options ? [{ name, options }] : [];
  });
}

export type GrantScope = { by: "calling" | "feature"; id: string };
export type GrantEdit = { id: string; enabled: boolean };
