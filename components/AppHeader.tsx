import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { getWardName } from "@/lib/data/ward-settings";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";
import { getUnverifiedProfileCount } from "@/lib/data/profile-verification";
import type { NavSection } from "@/lib/data/nav-sections";
import { NavDrawer } from "@/components/NavDrawer";
import { SignOutButton } from "@/components/SignOutButton";

/**
 * Shared top bar: wordmark (links home), a right-aligned context tag, and
 * sign-in state. Extracted out of the landing page so the dashboard (and
 * future pages) don't duplicate this markup.
 *
 * The wordmark reads "<ward name> Ward" (2026-10-03, the user's own
 * request: "take the name Ward OS and make it much less conspicuous...
 * put it only in the footer as is currently done") -- the app's own
 * product name no longer appears here at all, only in page footers,
 * which were untouched by this change. The ward name itself comes from
 * `ward_settings` (admin-editable via Table Admin), not a hardcoded
 * string -- see lib/data/ward-settings.ts.
 *
 * Gained an admin-only "needs verification" banner the same day, per
 * the user's own request: "there is notification for admins at the top
 * of the page (only seen by admins) to verify the individual and their
 * calling." Checks for logins not yet linked to a person (see
 * lib/data/profile-verification.ts) only when the viewer is already an
 * admin -- nobody else triggers that extra query, since this component
 * renders on nearly every route in the app.
 *
 * Gained a "signed in as" name next to Sign out, 2026-10-04, per the
 * user's own request after hitting exactly the confusion this solves
 * (testing against the wrong account without realizing it once roles
 * became calling-derived): "likely need to display some way to
 * identify the user showing the user is logged in as." Hovering it
 * shows the account's current features in a plain title tooltip --
 * useful for the same debugging moment, without adding visible
 * clutter to the header itself.
 *
 * Gained a persistent side nav toggle, 2026-11-05 (the user's own
 * request: "adding a menu on the side with the categories and the
 * features associated with those categories from our cleanup").
 * Renders `NavDrawer` (a Client Component, for its own open/closed
 * state) with a small hand-written "This week" group (Calendar and
 * public Announcements always; Youth Activities and both read-only
 * Lessons pages only when signed in) -- the rest of the categories (My
 * meetings/Announcements/My calling/Admin, from `getNavSections()`)
 * are fetched by `NavDrawer` itself, lazily, only once the drawer is
 * actually opened.
 *
 * **"This week" gained both read-only Lessons links, 2026-11-14** --
 * moved here from `getNavSections()`'s own "My meetings" section, per
 * the user's own request: "move the viewable lessons for youth and
 * adults into This Week. Recall that the youth items are only to be
 * viewed when logged in." Both pages already require a signed-in
 * session on their own (`redirect("/login")`), so, same as Youth
 * Activities right above them, they're simply omitted from this array
 * entirely for a logged-out visitor rather than shown as a dead link.
 *
 * **Deliberately NOT fetched here, 2026-11-08** -- this component
 * renders on nearly every page in the app, so calling
 * `getNavSections()` eagerly here (as a first pass briefly did) meant
 * every single page load paid for its underlying queries whether or
 * not anyone ever opened the menu. The user's own report, right after
 * that shipped: "Sluggish again." See `app/nav-actions.ts`'s own
 * comment for the lazy fetch this was replaced with.
 */
export async function AppHeader({ tag }: { tag?: string }) {
  const [{ user, profile }, wardName] = await Promise.all([getSessionUser(), getWardName()]);
  const canVerifyLogins = hasFeature(profile, "verify_logins");
  const unverifiedCount = canVerifyLogins ? await getUnverifiedProfileCount() : 0;
  const whoAmI = profile?.display_name || profile?.email || null;
  const featureList = profile && profile.features.size > 0 ? Array.from(profile.features).sort().join(", ") : "no features";

  const thisWeekSection: NavSection = {
    title: "This week",
    links: [
      { title: "Announcements", href: "/announcements/public" },
      { title: "Calendar", href: "/calendar" },
      ...(user
        ? [
            { title: "Youth Activities", href: "/youth-activities?readonly=1" },
            { title: "YM/YW Lessons", href: "/ym-yw-lessons" },
            { title: "Elders Quorum / Relief Society Lessons", href: "/adult-teaching-lessons" },
          ]
        : []),
    ],
  };

  return (
    <>
      {/* prefetch={false} on every Link in this component (2026-10-12,
          see Tile.tsx's own comment for the full diagnosis) -- this
          header renders on nearly every page in the app, so its Home
          link alone was re-firing a background prefetch on every
          single navigation, all session long. */}
      {unverifiedCount > 0 && (
        <Link
          href="/admin/verify-logins"
          prefetch={false}
          className="mb-4 block rounded border border-accent/40 bg-accent/10 px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-accent/20"
        >
          {unverifiedCount} login{unverifiedCount === 1 ? "" : "s"} need{unverifiedCount === 1 ? "s" : ""} verification &rarr;
        </Link>
      )}
      {/* flex-col on mobile, flex-row from sm up (2026-10-31, mobile-
          friendliness pass) -- the right-hand cluster can carry a long
          tag (e.g. "Recognitions & Advancements Planning") plus a
          "signed in as" name plus Sign out, which never wrapped and
          had no responsive breakpoint at all: on a narrow phone it
          would either overflow the viewport (dragging the whole page
          into horizontal scroll) or crush the wordmark down to
          nothing. Stacking the two rows, and letting the cluster wrap
          with flex-wrap, keeps everything on screen without changing
          anything about the existing side-by-side layout at sm+.

          Sticky, 2026-12-02 (the user's own request) -- `bg-paper`
          matches the page's own background exactly (see globals.css'
          `body` rule), so content scrolling up underneath is fully
          covered, not just overlapped; `border-b` doubles as the
          visible seam against whatever scrolls past beneath it.
          `z-20` matches DualScrollbar's own sticky chrome tier
          (`components/DualScrollbar.tsx`) -- above ordinary page
          content, but still below every dropdown/modal/the nav
          drawer itself (all z-40/z-50), so none of those render
          underneath this once it's stuck. This only sticks each
          page's own header *within whatever width that page's own
          wrapper already gives it* -- AppHeader renders inside a
          per-page `<main>` with its own max-width, not a shared
          full-bleed layout, so on a narrower page the stuck bar stays
          confined to that same column rather than spanning the whole
          viewport; restructuring every one of AppHeader's 59 call
          sites to change that was out of scope for what was asked. */}
      <header className="sticky top-0 z-20 flex flex-col gap-2 border-b border-rule bg-paper pb-6 sm:flex-row sm:items-baseline sm:justify-between">
        <div className="flex items-center gap-3">
          <NavDrawer thisWeekSection={thisWeekSection} />
          <Link
            href="/"
            prefetch={false}
            className="font-display text-xl tracking-tight text-ink transition-colors hover:text-ink-muted"
          >
            {wardName} Ward
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          {tag && <span className="font-mono text-xs uppercase tracking-wider text-ink-muted">{tag}</span>}
          {whoAmI && (
            <span className="text-xs text-ink-muted" title={`Features: ${featureList}`}>
              {whoAmI}
            </span>
          )}
          {user ? (
            <SignOutButton signOutAction={signOut} />
          ) : (
            <Link
              href="/login"
              prefetch={false}
              className="font-mono text-xs uppercase tracking-wider text-ink-muted transition-colors hover:text-ink"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>
    </>
  );
}