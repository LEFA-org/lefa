import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { Button, Chip, NativeSelect, Tag, Tooltip } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { EXPLORE_TOPICS, PRODUCTION_METHODS } from '@api/lib/creator-space-config';

// Category · 3D available · Buildable + 정렬. 상태는 URL에 — 공유 · 새로고침해도 같다
// keep: 필터를 지워도 남길 주소 값 (검색어 · 탭)
// defaultSort: 주소에 sort가 없을 때의 정렬 (프로필은 Recent)
export function GalleryToolbar({ categories, total, keep, defaultSort = 'recommended' }: { categories: string[]; total: number; keep?: string[]; defaultSort?: 'recommended' | 'recent' }) {
  const router = useRouter(); const path = usePathname(); const sp = useSearchParams(); const t = useT();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); n.delete('page'); if (v === null || v === '') n.delete(k); else n.set(k, v); router.replace(`${path}?${n}`, { scroll: false }); };
  const category = sp.get('category') ?? ''; const has3d = sp.get('3d') === '1'; const buildable = sp.get('buildable') === '1'; const sort = sp.get('sort') ?? defaultSort;
  const topic = EXPLORE_TOPICS.find(([v]) => v === sp.get('topic'))?.[1]; const made = PRODUCTION_METHODS.find(([v]) => v === sp.get('made'))?.[1];
  const applied = [topic && { k: 'topic', l: t(topic) }, made && { k: 'made', l: t(made) }, category && { k: 'category', l: t(category) }, has3d && { k: '3d', l: t('3D available') }, buildable && { k: 'buildable', l: t('Buildable') }].filter(Boolean) as { k: string; l: string }[];
  return (
    <div className="lf-toolbar">
      <div className="lf-toolbar__row">
        <div className="lf-scroll-x">
          <NativeSelect aria-label={t('Category')} value={category} onChange={(e) => set('category', e.target.value)} style={{ width: 170 }}>
            <option value="">{t('All categories')}</option>
            {categories.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </NativeSelect>
          <Chip selected={has3d} onClick={() => set('3d', has3d ? null : '1')}>{t('3D available')}</Chip>
          <Tooltip content={t('Comes with instructions and a parts list')}><Chip selected={buildable} onClick={() => set('buildable', buildable ? null : '1')}>{t('Buildable')}</Chip></Tooltip>
        </div>
        <div className="lf-row">
          <span className="lf-caption lf-hide-mobile">{t('Sort by')}</span>
          <NativeSelect aria-label={t('Sort')} value={sort} onChange={(e) => set('sort', e.target.value === defaultSort ? null : e.target.value)} style={{ width: 160 }}>
            <option value="recommended">{t.ctx('Recommended', 'sort')}</option><option value="recent">{t.ctx('Recent', 'sort')}</option><option value="popular">{t.ctx('Popular', 'sort')}</option>
          </NativeSelect>
        </div>
      </div>
      <div className="lf-row lf-row--wrap">
        <b style={{ fontSize: 14, fontWeight: 500 }}>{t.plural(total, 'work')}</b>
        {applied.map((a) => <Tag key={a.k} onRemove={() => set(a.k, null)} removeLabel={t.ctx('Remove {name}', 'filter', { name: a.l })}>{a.l}</Tag>)}
        {applied.length > 0 && <Button variant="ghost" size="sm" onClick={() => {
          const n = new URLSearchParams(); for (const k of keep ?? ['q', 'view']) { const v = sp.get(k); if (v) n.set(k, v); }
          router.replace(path + (n.size ? `?${n}` : ''), { scroll: false });
        }}>{t('Clear filters')}</Button>}
      </div>
    </div>
  );
}
