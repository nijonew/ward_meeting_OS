"use client";

import { useRef } from "react";

/**
 * A thin strip pinned to a table header cell's own right edge -- drag
 * it to resize that one column, double-click to reset it back to its
 * default width. Built for Calling Planning's own grid (2026-11-28,
 * the user's own request: "Is there a way to make the columns in the
 * tables have adjustable widths?" -> "Try Calling Planning first"),
 * as its own shared component so a later grid can reuse the drag
 * mechanics without rebuilding them -- pair with `useResizableColumns`
 * (`lib/hooks/use-resizable-columns.ts`), which actually tracks/
 * persists the width this reports deltas against.
 *
 * Uses the Pointer Events API with `setPointerCapture` rather than
 * attaching `window`-level `mousemove`/`mouseup` listeners -- once a
 * drag starts, the browser keeps delivering `pointermove`/`pointerup`
 * to this exact element even after the pointer leaves its bounds (or
 * the whole viewport), so no manual listener add/remove/cleanup is
 * needed, and it works the same for mouse, pen, and touch.
 *
 * The caller's own header cell needs `position: relative` for this
 * absolutely-positioned strip to anchor against; it renders nothing of
 * its own size-wise, so it doesn't affect the cell's layout otherwise.
 */
export function ColumnResizeHandle({
  onResize,
  onReset,
}: {
  /** Called with the pointer's horizontal movement (px) since the
   *  last call, on every `pointermove` during an active drag. */
  onResize: (deltaX: number) => void;
  /** Called on double-click -- resets the column to its default width. */
  onReset: () => void;
}) {
  const lastXRef = useRef(0);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Stops the drag from also selecting header text or bubbling into
    // this grid's own sort/filter controls right next to it.
    e.preventDefault();
    e.stopPropagation();
    lastXRef.current = e.clientX;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // `buttons` is a bitmask -- 1 means the primary button is still
    // held; without this check, a pointer merely hovering back over an
    // already-released handle (capture lets stray events still arrive
    // briefly) would otherwise keep resizing.
    if (!(e.buttons & 1)) return;
    const delta = e.clientX - lastXRef.current;
    if (delta !== 0) {
      onResize(delta);
      lastXRef.current = e.clientX;
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      title="Drag to resize. Double-click to reset."
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onDoubleClick={onReset}
      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-accent/50 active:bg-accent"
    />
  );
}
