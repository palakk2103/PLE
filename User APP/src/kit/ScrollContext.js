import { createContext, useContext } from 'react';

/**
 * The scroll view a piece of content sits in (the shell's page, or a sheet's
 * body), so something inside it can bring itself into view — the web does this
 * with `scrollIntoView`.
 */
export const ScrollContext = createContext(null);

export function useScrollContainer() {
  return useContext(ScrollContext);
}

/** Scroll `ref`'s element to the middle of its scroll container. */
export function scrollIntoView(container, ref) {
  const scroll = container?.current;
  const node = ref?.current;
  if (!scroll || !node) return;
  try {
    const inner = scroll.getInnerViewRef?.() ?? scroll.getInnerViewNode?.();
    node.measureLayout(
      inner,
      (x, y, w, h) => scroll.scrollTo({ y: Math.max(0, y - 160 + h / 2), animated: true }),
      () => {}
    );
  } catch {
    /* best-effort, as on the web */
  }
}
