import type { Scheme } from '@/types';

/**
 * Offline scheme catalogue: the 31 authoritative scheme JSON files from
 * backend/data/schemes, bundled as one lazily-loaded chunk so the rest of the
 * app stays small and the demo works with no backend at all.
 */
let cache: Scheme[] | null = null;
let pending: Promise<Scheme[]> | null = null;

export async function loadCatalogue(): Promise<Scheme[]> {
  if (cache) return cache;
  if (!pending) {
    pending = import('./schemes.json').then((m) => {
      cache = (m.default as unknown as Scheme[]).map((s) => ({ ...s }));
      return cache;
    });
  }
  return pending;
}

export async function findScheme(idOrCode: string): Promise<Scheme | undefined> {
  const all = await loadCatalogue();
  const key = (idOrCode || '').toLowerCase();
  // Accept legacy demo ids such as "scheme-pm-kisan-01" so old bookmarks keep working.
  const legacy = key.replace(/^scheme-/, '').replace(/-\d+$/, '');
  return all.find((s) => [s.id.toLowerCase(), s.scheme_code.toLowerCase()].some((k) => k === key || k === legacy));
}
