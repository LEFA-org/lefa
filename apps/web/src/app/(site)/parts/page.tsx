import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getViewer } from '@/lib/auth';
import { catalog } from '@/lib/parts/catalog';
import { searchParts } from '@/lib/parts/search';
import { myParts } from '@/lib/queries/parts';
import { plural } from '@/lib/view';
import { EmptyState } from '@/ui';
import { PartsSearchBox } from './PartsSearchBox';

type SP = Promise<{ q?: string }>;
export async function generateMetadata({ searchParams }: { searchParams: SP }): Promise<Metadata> { const q = (await searchParams).q; return { title: q ? `“${q}” — Parts` : 'Parts' }; }

export default async function PartsPage({ searchParams }: { searchParams: SP }) {
  const q = ((await searchParams).q ?? '').trim().slice(0, 60);
  const [cat, viewer] = await Promise.all([catalog(), getViewer()]);
  const results = q ? searchParts(cat, q) : [];
  const owned = new Map<string, number>();
  if (viewer && results.length) for (const r of (await myParts(viewer.id)).rows) owned.set(r.part, (owned.get(r.part) ?? 0) + r.qty);
  const total = Object.values(cat.parts).filter(([n]) => !n.startsWith('~')).length;
  return (
    <main className="lf-page lf-narrow">
      <h1 className="lf-title" style={{ marginBottom: 6 }}>Parts</h1>
      <p className="lf-caption" style={{ marginBottom: 16 }}>Search {total.toLocaleString('en')} parts from the LDraw library by number (LDraw or BrickLink) or name.</p>
      <PartsSearchBox initial={q} />
      {q && (results.length ? (
        <div className="lf-stack" style={{ gap: 4, marginTop: 20 }}>
          <p className="lf-caption">{results.length === 60 ? 'First 60 matches' : plural(results.length, 'match', 'matches')}</p>
          <ul className="lf-partlist">
            {results.map((r) => (
              <li key={r.id}><Link href={`/parts/${encodeURIComponent(r.id)}`}>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span className="lf-clamp1" style={{ fontWeight: 500 }}>{r.name}</span><span className="lf-caption">LDraw {r.id}{r.bricklink && r.bricklink !== r.id ? ` · BrickLink ${r.bricklink}` : ''}</span></span>
                {owned.get(r.id) ? <span className="lf-caption">{owned.get(r.id)} in My parts</span> : null}
              </Link></li>
            ))}
          </ul>
        </div>
      ) : <EmptyState icon={<Search size={20} />} title={`No parts match “${q}”`} description="Try the number printed on the part, a shorter name, or a BrickLink number." />)}
    </main>
  );
}
