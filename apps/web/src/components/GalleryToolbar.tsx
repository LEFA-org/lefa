import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Button, Chip, NativeSelect, Tag, Tooltip } from 'ultima-ds';

// Category · 3D available · Buildable + 정렬. 상태는 URL에 — 공유 · 새로고침해도 같다
// keep: 필터를 지워도 남길 주소 값 (검색어 · 탭)
// defaultSort: 주소에 sort가 없을 때의 정렬 (프로필은 Recent)
export function GalleryToolbar({ categories, total, noun = 'projects', keep, defaultSort = 'recommended' }: { categories: string[]; total: number; noun?: string; keep?: string[]; defaultSort?: 'recommended' | 'recent' }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); n.delete('page'); if (v === null || v === '') n.delete(k); else n.set(k, v); router.replace(`${path}?${n}`, { scroll: false }); };
  const category = sp.get('category') ?? ''; const has3d = sp.get('3d') === '1'; const buildable = sp.get('buildable') === '1'; const sort = sp.get('sort') ?? defaultSort;
  const applied = [category && { k: 'category', l: category }, has3d && { k: '3d', l: '3D available' }, buildable && { k: 'buildable', l: 'Buildable' }].filter(Boolean) as { k: string; l: string }[];
  return (
    <div className="lf-toolbar">
      <div className="lf-toolbar__row">
        <div className="lf-scroll-x">
          <NativeSelect aria-label="Category" value={category} onChange={(e) => set('category', e.target.value)} style={{ width: 170 }}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </NativeSelect>
          <Chip selected={has3d} onClick={() => set('3d', has3d ? null : '1')}>3D available</Chip>
          <Tooltip content="Comes with instructions and a parts list"><Chip selected={buildable} onClick={() => set('buildable', buildable ? null : '1')}>Buildable</Chip></Tooltip>
        </div>
        <div className="lf-row">
          <span className="lf-caption lf-hide-mobile">Sort by</span>
          <NativeSelect aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value === defaultSort ? null : e.target.value)} style={{ width: 160 }}>
            <option value="recommended">Recommended</option><option value="recent">Recent</option><option value="popular">Popular</option>
          </NativeSelect>
        </div>
      </div>
      <div className="lf-row lf-row--wrap">
        <b style={{ fontSize: 14, fontWeight: 500 }}>{total} {total === 1 ? noun.replace(/s$/, '') : noun}</b>
        {applied.map((a) => <Tag key={a.k} onRemove={() => set(a.k, null)} removeLabel={`Remove ${a.l}`}>{a.l}</Tag>)}
        {applied.length > 0 && <Button variant="ghost" size="sm" onClick={() => {
          const n = new URLSearchParams(); for (const k of keep ?? ['q', 'view']) { const v = sp.get(k); if (v) n.set(k, v); }
          router.replace(path + (n.size ? `?${n}` : ''), { scroll: false });
        }}>Clear filters</Button>}
      </div>
    </div>
  );
}
