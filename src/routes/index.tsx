import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Tile, TileGrid, sectionLabelClass } from "@/src/components/Tile";
import { buildNavSections } from "@/src/features/meetings/home-nav-sections";
import { sessionQuery } from "../features/auth/session.queries";
import { getHomePage } from "../features/meetings/home-page.functions";
import { homePageKey } from "../features/meetings/meeting-cache";

const homePageQuery = queryOptions({
  queryKey: homePageKey,
  queryFn: () => getHomePage(),
});

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await context.queryClient.fetchQuery(homePageQuery);
  },
  component: Home,
});

function Home() {
  const { data: { signedIn } } = useSuspenseQuery(sessionQuery);
  const { data: { programId, programLoadFailed, ...navigation }, refetch, isFetching } = useSuspenseQuery(homePageQuery);
  const navSections = buildNavSections(navigation);

  return (
    <>
      <section className="mt-10">
        {!signedIn && (
          /* Both facts the 2026-11-14 request asked for -- sign in for the
             tools, and an admin verifies before anything else opens up -- in
             one sentence instead of three lines. The "Sign in" lead carries
             less weight now that the header has a real primary button for it. */
          <p className="text-caption text-ink-muted">
            Sign in for meeting and planning tools. An admin verifies your account before
            anything beyond the Sacrament Meeting Program and Announcements opens up.
          </p>
        )}
        {signedIn && !navigation.verified && (
          <p className="text-caption text-ink-muted">
            You&rsquo;re signed in, but an admin still needs to verify your account before you
            have access to anything else.
          </p>
        )}
      </section>

      <section className="mt-8">
        <p className={sectionLabelClass}>This week</p>
        <TileGrid>
          {programId ? (
            <Tile title="Sacrament Meeting Program" to="/meetings/$id/public" params={{ id: programId }} />
          ) : (
            <li>
              <div className="flex h-full flex-col rounded border border-rule/60 px-5 py-4">
                <span className="font-display text-display-s text-ink/40">Sacrament Meeting Program</span>
                {programLoadFailed ? (
                  <div role="alert" className="mt-2 text-body text-ink-muted">
                    <p>Could not check whether the program is available.</p>
                    <button type="button" className="underline" disabled={isFetching} onClick={() => void refetch()}>Try again</button>
                  </div>
                ) : (
                  <span className="mt-2 font-body text-mono-label uppercase text-ink-muted/70">
                    Available on the day of the meeting
                  </span>
                )}
              </div>
            </li>
          )}
          <Tile title="Announcements" to="/announcements/public" />
          <Tile title="Calendar" to="/calendar" search={{ y: undefined, m: undefined }} />
          <Tile
            title="Youth Activities"
            to={navigation.verified ? "/youth-activities" : undefined}
            search={{ readonly: 1 }}
            disabledLabel={navigation.verified ? undefined : signedIn ? "Awaiting admin verification" : "Sign in to view"}
          />
          <Tile
            title="YM/YW Lessons"
            to={navigation.verified ? "/ym-yw-lessons" : undefined}
            search={{ class: undefined, through: undefined }}
            disabledLabel={navigation.verified ? undefined : signedIn ? "Awaiting admin verification" : "Sign in to view"}
          />
          <Tile
            title="Elders Quorum / Relief Society Lessons"
            to={navigation.verified ? "/adult-teaching-lessons" : undefined}
            search={{ class: undefined, through: undefined }}
            disabledLabel={navigation.verified ? undefined : signedIn ? "Awaiting admin verification" : "Sign in to view"}
          />
        </TileGrid>
      </section>

      {navSections.map((section) => (
        <section key={section.title} className="mt-10">
          <p className={sectionLabelClass}>{section.title}</p>
          <TileGrid>
            {section.links.map((link) => (
              <Tile
                key={link.to + JSON.stringify(link.search ?? {}) + JSON.stringify(link.params ?? {})}
                title={link.title}
                to={link.to}
                search={link.search}
                params={link.params}
              />
            ))}
          </TileGrid>
        </section>
      ))}

      <footer className="mt-auto pt-16 text-caption text-ink-muted">
        Ward OS &mdash; Heritage Ward &mdash; Syracuse Utah Stake
      </footer>
    </>
  );
}
