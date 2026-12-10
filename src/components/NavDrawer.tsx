import { useEffect, useState } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getHomePage } from "@/src/features/meetings/home-page.functions";
import { homePageKey } from "@/src/features/meetings/meeting-cache";
import { buildNavSections, type NavSection } from "@/src/features/meetings/home-nav-sections";

/**
 * The persistent side navigation, restored per design.md after the
 * TanStack Start migration dropped it entirely. Rendered from the root
 * layout so it shows up on every page, matching the pre-migration
 * app's own `AppHeader`-driven placement.
 *
 * A toggle button + slide-in panel + overlay, not a layout column --
 * same reasoning as before: no page in this app has a shared
 * two-column layout to push content into.
 *
 * `thisWeekSection` is handed down from the root layout (cheap --
 * built straight from the same session check it already does). Every
 * other category (My meetings/My calling/My Reminders/Admin) is
 * resolved from `getHomePage()` -- the exact same query the home page
 * itself uses (`homePageKey`), `enabled` only once the drawer is
 * actually opened, so a page other than "/" never pays for it until
 * someone actually clicks the toggle, and opening it while already on
 * "/" is instant (the data's already cached).
 */
export function NavDrawer({ thisWeekSection }: { thisWeekSection: NavSection }) {
  const [open, setOpen] = useState(false);
  const pathname = useLocation({ select: (location) => location.pathname });

  const { data, isLoading } = useQuery({
    queryKey: homePageKey,
    queryFn: () => getHomePage(),
    enabled: open,
  });

  // Closes on navigation by comparing the path against its own last-
  // seen value during render, not inside a useEffect -- same pattern
  // this app's own grid forms already use for "reset state when a prop
  // changes" without tripping react-hooks/set-state-in-effect.
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const featureSections = data ? buildNavSections(data) : [];
  const sections: NavSection[] = [thisWeekSection, ...featureSections];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open navigation menu"
        aria-expanded={open}
        className="flex h-8 w-8 shrink-0 flex-col items-center justify-center gap-[3px] rounded border border-rule text-ink-muted transition-colors hover:border-rule-strong hover:text-ink"
      >
        <span className="h-[1.5px] w-4 bg-current" />
        <span className="h-[1.5px] w-4 bg-current" />
        <span className="h-[1.5px] w-4 bg-current" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-ink/40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <nav
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-rule bg-surface p-5 shadow-lg"
            aria-label="Site navigation"
          >
            <div className="flex items-center justify-between">
              <span className="font-body text-caption uppercase tracking-wider text-ink-muted">Menu</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close navigation menu"
                className="text-ink-muted hover:text-ink"
              >
                &times;
              </button>
            </div>

            <div className="mt-6 flex flex-col gap-6">
              {sections.map((section) => (
                <div key={section.title}>
                  <p className="font-body text-[11px] uppercase tracking-wider text-ink-muted/70">{section.title}</p>
                  <ul className="mt-2 flex flex-col gap-1">
                    {section.links.map((link) => (
                      <li key={link.title}>
                        <Link
                          to={link.to}
                          search={link.search}
                          params={link.params}
                          onClick={() => setOpen(false)}
                          className="block rounded px-2 py-1.5 text-body text-ink transition-colors hover:bg-accent-soft"
                        >
                          {link.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {isLoading && <p className="text-caption text-ink-muted">Loading&hellip;</p>}
            </div>
          </nav>
        </>
      )}
    </>
  );
}
