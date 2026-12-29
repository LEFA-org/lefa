// S03 투어 블록 편집 칸: 제목 · 보여줄 투어 · 먼저 보일 것 · 작품 화면에 보이기(= 블록 숨기기) · 투어 장면 고치기
import { Pencil } from 'lucide-react';
import { Input, SegmentedControl, Switch } from 'ultima-ds';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import type { StoryTourInfo } from '@api/lib/story-tour';
import { STORY_LIMITS, type StoryBlockContent, type StoryData, type TourKind } from '@api/lib/story-config';
import '@/styles/story-blocks.css';

export function TourPanel({ block, info, workId, patch, onShow }: { block: StoryBlockContent; info: StoryTourInfo; workId: string; patch: (d: Partial<StoryData>) => void; onShow: (on: boolean) => void }) {
  const t = useT(); const { data } = block;
  const web = data.web !== false; const model = data.model !== false;
  const day = info.web?.publishedAt ? t.date(info.web.publishedAt, { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
  const cards = [
    { key: 'web', on: web, last: web && !model, name: t('Web tour'), sub: info.web ? t('Photos · {n} scenes · published {date}', { n: info.web.view.points.length, date: day }) : t('No published web tour yet.') },
    { key: 'model', on: model, last: model && !web, name: t('Look around in 3D'), sub: info.model ? `${t('3D model v{n}', { n: info.model.version })} · ${t('turn it and zoom in')}` : t('No 3D model yet.') },
  ] as const;
  return (
    <section className="lf-stack" style={{ gap: 14 }} aria-label={t('Tour block')}>
      <h2 className="lf-h2">{t('Tour block')}</h2>
      <label className="lf-se-story__field"><span>{t('Block title')}</span><Input value={data.title ?? ''} maxLength={STORY_LIMITS.title} placeholder={t('Tour of this work')} onChange={(e) => patch({ title: e.target.value })} /></label>
      <fieldset className="lf-tourpick">
        <legend>{t('Tours to show')}</legend>
        {cards.map((c) => (
          <label key={c.key} className="lf-tourpick__card" data-on={c.on || undefined}>
            {/* 마지막 하나는 끌 수 없다 — 블록을 통째로 감추려면 아래 스위치 */}
            <input type="checkbox" checked={c.on} disabled={c.last} onChange={(e) => patch({ [c.key]: e.target.checked })} />
            <span><b>{c.name}</b><span className="lf-caption">{c.sub}</span></span>
          </label>
        ))}
      </fieldset>
      {info.model && !info.model.everyone && <p className="lf-caption">{t('Visitors can’t see the 3D model with the current work settings.')}</p>}
      {web && model && (
        <div className="lf-se-story__field"><span>{t('Show first')}</span>
          <SegmentedControl aria-label={t('Show first')} value={data.first ?? 'web'} onValueChange={(v) => patch({ first: v as TourKind })} options={[{ value: 'web', label: t('Web tour') }, { value: '3d', label: t('Look around in 3D') }]} />
        </div>
      )}
      <label className="lf-tourpick__show">
        <span><b>{t('Show on the work page')}</b><span className="lf-caption">{t('Turning it off doesn’t delete the tour.')}</span></span>
        <Switch checked={!block.hidden} aria-label={t('Show on the work page')} onChange={(e) => onShow(e.target.checked)} />
      </label>
      {info.editable && <LinkButton href={`/studio/projects/${workId}/tour`} variant="secondary" full icon={<Pencil size={16} />}>{t('Edit tour scenes')}</LinkButton>}
      <p className="lf-caption">{t('Move it with the arrows in the block list and it moves to the same place on the work page.')}</p>
    </section>
  );
}
