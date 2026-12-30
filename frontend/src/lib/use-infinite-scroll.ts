'use client';

import { useCallback, useRef } from 'react';

export const SCROLL_LOAD_THRESHOLD_PX = 160;

/** True when the user has scrolled within `threshold` px of the bottom of a scroll container. */
export function isNearScrollEnd(el: HTMLElement, threshold = SCROLL_LOAD_THRESHOLD_PX) {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= threshold;
}

/** Attach to `onScroll` on the leads pane or a pipeline column to fetch the next page (20 leads). */
export function useNearScrollEndHandler(loadMore: () => void, enabled: boolean) {
  const loadMoreRef = useRef(loadMore);
  loadMoreRef.current = loadMore;

  return useCallback(
    (e: React.UIEvent<HTMLElement>) => {
      if (!enabled) return;
      if (isNearScrollEnd(e.currentTarget)) loadMoreRef.current();
    },
    [enabled],
  );
}