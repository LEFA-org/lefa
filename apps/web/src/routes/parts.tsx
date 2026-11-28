import { Search } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { PartsSearchBox } from '@/components/parts/PartsSearchBox';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { EmptyState } from '@/ui';
import { plural } from '@api/lib/view';
import type { load } from '@api/loaders/parts';

export const loader = apiLoader<typeof load>('parts');
export const meta = ({ loaderData }: { loaderData?: { q: string } }) => title(loaderData?.q ? `“${loaderData.q}” — Parts` : 'Parts');

export default function PartsPage() {
  const { q, results, owned, total } = useLoaderData<typeof loader>();
  return (
    <main className="lf-page lf-narrow">
      <h1 className="lf-title" style={{ marginBottom: 6 }}>Parts</h1>
      <p className="lf-caption" style={{ marginBottom: 16 }}>Search {total.toLocaleString('en')} parts from the LDraw library by number (LDraw or BrickLink) or name.</p>
      <PartsSearchBox key={q} initial={q} />
      {q && (results.length ? (
        <div className="lf-stack" style={{ gap: 4, marginTop: 20 }}>
          <p className="lf-caption">{results.length === 60 ? 'First 60 matches' : plural(results.length, 'match', 'matches')}</p>
          <ul className="lf-partlist">
            {results.map((r) => (
              <li key={r.id}><Link href={`/parts/${encodeURIComponent(r.id)}`}>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span className="lf-clamp1" style={{ fontWeight: 500 }}>{r.name}</span><span className="lf-caption">LDraw {r.id}{r.bricklink && r.bricklink !== r.id ? ` · BrickLink ${r.bricklink}` : ''}</span></span>
                {owned[r.id] ? <span className="lf-caption">{owned[r.id]} in My parts</span> : null}
              </Link></li>
            ))}
          </ul>
        </div>
      ) : <EmptyState icon={<Search size={20} />} title={`No parts match “${q}”`} description="Try the number printed on the part, a shorter name, or a BrickLink number." />)}
    </main>
  );
}
