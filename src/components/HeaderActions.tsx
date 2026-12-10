import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Lets a page put its save button in the sticky header, so it stays on
 * screen however far down a long grid you've scrolled (2026-12-10, the
 * user's own request).
 *
 * A portal rather than lifting state: each page keeps its own save
 * button, with its own dirty tracking and pending state, exactly where
 * it was written -- only where it *renders* moves. React context still
 * flows through a portal, so a button inside a page's provider tree
 * keeps working after being painted into the header.
 *
 * One real caveat, and it is a DOM rule rather than a React one: a
 * portal does not carry form association. A `type="submit"` button
 * painted into the header is no longer inside its `<form>` and will not
 * submit it. Either drive the save from an onClick handler (which is
 * what most of these already do) or give the form an id and the button a
 * matching `form="..."` attribute, which associates them across the
 * tree the way the HTML spec intends.
 */
const HeaderActionsContext = createContext<HTMLElement | null>(null);

export function HeaderActionsProvider({ children }: { children: (slot: ReactNode) => ReactNode }) {
  // State, not a ref: the portal target has to be a value that triggers a
  // re-render once the node is attached, or the first page to mount would
  // find the context still null and render nothing into it.
  const [node, setNode] = useState<HTMLElement | null>(null);
  const slot = <div ref={setNode} className="flex flex-wrap items-center gap-2" />;
  return (
    <HeaderActionsContext.Provider value={node}>
      {children(slot)}
    </HeaderActionsContext.Provider>
  );
}

/**
 * Renders `children` into the header's action slot. Falls back to
 * rendering in place if there is no slot (any tree without the provider),
 * so a page is never left with no way to save.
 */
export function HeaderActions({ children }: { children: ReactNode }) {
  const node = useContext(HeaderActionsContext);
  return node ? createPortal(children, node) : <>{children}</>;
}
