import { redirect } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { Tile, TileGrid } from "@/components/Tile";
import { getSessionUser, hasFeature } from "@/lib/supabase/get-session-user";

/**
 * Hub page reached from the landing page's own tile grid (2026-10-10,
 * the user's own request -- see the previous version of this file's
 * own doc comment in git history for the full build-up through a
 * 7-tile first draft, then a 3-tile collapse once the four activity
 * views landed on `/youth-activities` instead).
 *
 * **Lived under its own "Youth program" section through 2026-11-14,
 * when that section was eliminated** -- the user's own request, the
 * same day Youth Teaching Management's own tile below was cut: "Move
 * Youth Activity planning into My Calling and eliminate youth program
 * on landing page and menus." This hub's own destination, feature
 * gate (`youth_activity_planning`), and every tile on it are
 * completely unaffected -- only which section of the landing
 * page/persistent nav links to it changed (see
 * `lib/data/nav-sections.ts`'s own comment).
 *
 * **Flattened back down to the real destinations directly, 2026-10-17**
 * (the user's own report: "There are too many levels to the tile
 * pages. I would like to enter the youth activity planning page and
 * immediately see tiles for upcoming activities, combined YM/YW,
 * combined YW, Combined YM, youth teaching management, activity
 * cancellations... Any other tiles can be hidden."). The 3-tile
 * version above had regressed into exactly the "too many levels"
 * problem it was trying to fix for the opposite reason -- "Youth
 * Activities" here was itself just another hub (`/youth-activities`)
 * with its own tile grid for the four real activity views, so reaching
 * Upcoming Activities took Home -> here -> Youth Activities -> Upcoming
 * Activities, three hops deep. This hub now links straight to all four
 * activity views itself, skipping that middle layer, plus the two
 * remaining real destinations (Youth Teaching Planning, Activity
 * Cancellations) -- six tiles total, matching the user's own list
 * exactly, in the order they gave it.
 *
 * `/youth-activities` itself is NOT deleted or redirected -- `/events`
 * (the public merged activities/ward-events listing) links straight to
 * it ("Manage Youth Activities"), and its own Manage tile is still the
 * real home for the cadence-rule engine and bulk Generate, neither of
 * which the user named in their six-tile list. Per their own "any other
 * tiles can be hidden" -- not "delete" -- those stay reachable (from
 * `/events`, or the de-emphasized text link at the bottom of this page),
 * just no longer a tile on this hub.
 *
 * **"Combined Activity Rotations" added as its own tile, 2026-12-05**
 * (the user's own request, right after that editing page was first
 * built under `/youth-activities/manage/rotations`: "I am not sure
 * where the manage hub is. I would prefer to have a tile on
 * .../youth-activity-planning"). Gated the same as Activity
 * Cancellations right next to it -- both are management actions, not
 * something an ordinary youth leader browsing activities needs.
 *
 * **"Youth Teaching Management" removed outright, 2026-11-08** (the
 * user's own request, moving teaching planning into "My meetings"/"My
 * calling" instead -- see `lib/data/nav-sections.ts`'s own comment for
 * the full reasoning): this hub's own tile was always just a
 * relabeling of what it previously called "Youth Teaching Calendar,"
 * the same `/youth-teaching-planning` destination either way -- it has
 * no real connection to youth ACTIVITIES specifically (it was only
 * ever placed here, 2026-10-10, because "Youth program" was the one
 * section both tools happened to share before this reorg). The
 * destination page itself is completely unaffected; only this one
 * now-redundant entry point into it is gone.
 */
export default async function YouthActivityPlanningPage() {
  const { user, profile } = await getSessionUser();
  if (!user) redirect("/login");

  const canManageActivities = hasFeature(profile, "youth_activity_planning");

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col px-6 py-12 sm:px-8">
      <AppHeader tag="Youth Activity Planning" />

      <Link href="/" className="mt-6 text-xs text-ink-muted hover:text-ink">
        &larr; Home
      </Link>

      <h1 className="rise-in mt-2 font-display text-3xl leading-tight sm:text-4xl">Youth Activity Planning</h1>

      <div className="mt-6">
        <TileGrid>
          <Tile title="Upcoming Activities" href="/youth-activities/upcoming" />
          <Tile
            title="Combined Young Men & Young Women Activities"
            href="/youth-activities/combined-ym-yw"
          />
          <Tile
            title="Combined Young Women Activities"
            href="/youth-activities/combined-yw"
          />
          <Tile
            title="Combined Young Men Activities"
            href="/youth-activities/combined-ym"
          />
          {canManageActivities && (
            <Tile
              title="Combined Activity Rotations"
              href="/youth-activities/manage/rotations"
            />
          )}
          {canManageActivities && (
            <Tile
              title="All-Youth Activity Cancellations"
              href="/youth-activity-cancellations"
            />
          )}
        </TileGrid>
      </div>

      {canManageActivities && (
        <Link href="/youth-activities" className="mt-8 text-xs text-ink-muted hover:text-ink">
          Need cadence rules or to bulk-generate activities? Youth Activities &rarr;
        </Link>
      )}
    </main>
  );
}
