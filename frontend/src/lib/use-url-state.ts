'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';

/**
 * Keeps list filters in the URL (?status=NEW&page=2) so they survive refresh,
 * back/forward navigation, and can be shared as links.
 */
export function useUrlState<K extends string>(keys: readonly K[]) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state = useMemo(() => {
    const s = {} as Record<K, string>;
    for (const k of keys) s[k] = searchParams.get(k) ?? '';
    return s;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const set = useCallback(
    (
      patch: Partial<Record<K, string | number | null | undefined>>,
      opts: { resetPage?: boolean } = { resetPage: true },
    ) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch) as [string, string | number | null | undefined][]) {
        if (v === undefined || v === null || v === '') sp.delete(k);
        else sp.set(k, String(v));
      }
      if (opts.resetPage && !('page' in patch)) sp.delete('page');
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  return [state, set] as const;
}
