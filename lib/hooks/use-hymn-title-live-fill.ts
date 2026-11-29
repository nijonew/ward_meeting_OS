import { useRef } from "react";
import { resolveHymnTitle, resolveHymnUrl, type HymnalIndexEntry } from "@/lib/data/hymnal-shared";

/** The two class strings a "Go to Hymn" link toggles between, exported
 *  so a caller's own initial (server-rendered) markup uses the exact
 *  same ones `applyLinkState` below switches to on every later
 *  keystroke -- the two can never drift apart on what "enabled" looks
 *  like. */
export const HYMN_LINK_ENABLED_CLASS = "text-accent hover:text-accent-deep";
export const HYMN_LINK_DISABLED_CLASS = "pointer-events-none text-ink-muted/40";

/** Toggles a "Go to Hymn" anchor between live and disabled, matching
 *  whether the current hymn number actually resolved to a real link. */
function applyLinkState(link: HTMLAnchorElement, url: string | null) {
  if (url) {
    link.href = url;
    link.removeAttribute("aria-disabled");
    link.classList.remove(...HYMN_LINK_DISABLED_CLASS.split(" "));
    link.classList.add(...HYMN_LINK_ENABLED_CLASS.split(" "));
  } else {
    link.removeAttribute("href");
    link.setAttribute("aria-disabled", "true");
    link.classList.add(...HYMN_LINK_DISABLED_CLASS.split(" "));
    link.classList.remove(...HYMN_LINK_ENABLED_CLASS.split(" "));
  }
}

/**
 * Wires a hymn-number input to live-fill a sibling title input from
 * Music Reference (2026-10-03, the user's own request: "If I put in a
 * hymn number please then pre-fill the name next to it"). Returns a
 * change handler for the number field, plus a ref the title field
 * itself needs attached.
 *
 * **Bug fixed 2026-10-03** (the user's own report: "I started to type
 * 121 and it only recognized the 1 and brought up the corresponding
 * hymn number 1 title. Then when I deleted the 121 the hymn number 1
 * title stayed"). The original version only auto-filled when the title
 * field was *blank* -- works for the first digit, but the moment that
 * digit fills the title, every later digit's own "is it blank" check
 * comes back false, even though nothing the user actually typed is in
 * there. This tracks the exact value *this hook* last wrote into the
 * title field instead: a later keystroke can tell "still holds what I
 * filled last time, safe to replace" apart from "the user has since
 * typed their own title here, leave it alone." An unresolved number
 * clears the title back to blank (rather than leaving a stale,
 * no-longer-matching title showing) -- the user's own second report,
 * deleting the number should clear the title that came from it.
 *
 * **Gained `linkRef`, 2026-11-28** (the user's own request: "Is there a
 * way to add a 'Go to Hymn' link next to the hymn field in the
 * planning view... and make it dynamic to the hymn as it changes?").
 * Attach it to a "Go to Hymn" `<a>` right next to the number/title
 * fields -- `onNumberChange` keeps its `href` (and enabled/disabled
 * look) in sync with whatever the number currently resolves to, same
 * live-as-you-type behavior as the title, via a direct DOM write
 * rather than React state (consistent with every other field here
 * being uncontrolled). The caller still has to render the link's own
 * *initial* state itself, from the row's already-saved number (via
 * `resolveHymnUrl` directly) -- this hook only takes over from the
 * first keystroke on, exactly like `titleRef`'s own initial
 * `defaultValue` already works.
 */
export function useHymnTitleLiveFill(hymnalIndex: HymnalIndexEntry[]) {
  const titleRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const lastAutoFilledRef = useRef("");

  const onNumberChange = (raw: string) => {
    const titleInput = titleRef.current;
    if (titleInput && titleInput.value === lastAutoFilledRef.current) {
      const title = resolveHymnTitle(raw, hymnalIndex) ?? "";
      titleInput.value = title;
      lastAutoFilledRef.current = title;
    }

    const link = linkRef.current;
    if (link) applyLinkState(link, resolveHymnUrl(raw, hymnalIndex));
  };

  return { titleRef, linkRef, onNumberChange };
}
