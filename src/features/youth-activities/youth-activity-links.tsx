import { Link } from "@tanstack/react-router";
import { activityPages } from "./youth-activity-view.queries";

export const youthActivityLinkClass = "block rounded border border-rule bg-surface p-3";

export function YouthActivityLinks({ readonly }: { readonly?: 1 }) {
  return Object.entries(activityPages).map(([view, { title }]) => (
    <li key={view}>
      <Link to="/youth-activities/$view" params={{ view }} search={{ readonly }}
        className={youthActivityLinkClass}>{title}</Link>
    </li>
  ));
}
