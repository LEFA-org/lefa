import { getViewer } from '@api/lib/auth';
import { catalog } from '@api/lib/parts/catalog';
import { searchParts } from '@api/lib/parts/search';
import { myParts } from '@api/lib/queries/parts';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const q = (sp.q ?? '').trim().slice(0, 60);
  const [cat, viewer] = await Promise.all([catalog(), getViewer()]);
  const results = q ? searchParts(cat, q) : [];
  const owned: Record<string, number> = {};
  if (viewer && results.length) for (const r of (await myParts(viewer.id)).rows) owned[r.part] = (owned[r.part] ?? 0) + r.qty;
  const total = Object.values(cat.parts).filter(([n]) => !n.startsWith('~')).length;
  return { q, results, owned, total };
}
