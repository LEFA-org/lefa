// 작업실 S02 (CREATOR_SPACE_ENABLED) 기본 정보 탭의 조각: 작품 구성 바로가기 · 사진 · 3D 카드 · 새 작품의 시작 셋
import { Box, ChevronRight, Globe, Images, LayoutTemplate, NotebookPen, Plus, Upload } from 'lucide-react';
import { Button, Tag } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import type { StudioPhoto } from '@api/lib/queries/studio';

export type Composition = { blocks: number; scenes: number; storyChanged: boolean; journal: number; journalPublic: number };
type Go = (to: 'photos' | 'model' | 'story' | 'journal' | 'publish') => void;

export function WorkComposition({ photos, version, info, published, changes, go }: { photos: number; version: number | null; info: Composition; published: boolean; changes: number; go: Go }) {
  const t = useT();
  const rows = [
    ['photos', Images, t('Photos · 3D'), [t('Photos: {n}', { n: photos }), version ? t('3D v{v}', { v: version }) : ''].filter(Boolean).join(' · '), ''],
    ['story', LayoutTemplate, t('Story'), [t('Blocks: {n}', { n: info.blocks }), t('Scenes: {n}', { n: info.scenes })].join(' · '), info.storyChanged ? t('Changed') : ''],
    ['journal', NotebookPen, t('Build journal'), [t('Entries: {n}', { n: info.journal }), t('Public: {n}', { n: info.journalPublic })].join(' · '), ''],
    ['publish', Globe, t('Publish settings'), published ? t('Changes: {n}', { n: changes }) : t('Not published'), published && changes ? t('Not checked') : ''],
  ] as const;
  return (
    <section className="lf-panel lf-stack lf-wk__comp" aria-labelledby="wk-comp">
      <h2 id="wk-comp" className="lf-h2" style={{ fontSize: 16 }}>{t('What’s in this work')}</h2>
      <ul>
        {rows.map(([key, Icon, name, meta, badge]) => (
          <li key={key}>
            <button type="button" onClick={() => go(key)} data-testid={`comp-${key}`}>
              <Icon size={18} aria-hidden />
              <span className="lf-wk__compname"><b>{name}</b><span className="lf-caption">{meta}</span></span>
              {badge && <Tag color="warning" dot>{badge}</Tag>}
              <ChevronRight size={16} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function MediaCard({ photos, coverId, version, viewable, go }: { photos: StudioPhoto[]; coverId: string | null; version: number | null; viewable: boolean; go: Go }) {
  const t = useT();
  const list = [...photos].sort((a, b) => Number(b.id === coverId) - Number(a.id === coverId));
  return (
    <section className="lf-panel lf-stack lf-se__card" aria-label={t('Photos · 3D')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
        <h2 className="lf-h2">{t('Photos · 3D')}</h2>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          <Button variant="secondary" leadingIcon={<Plus size={16} />} onClick={() => go('photos')}>{t('Add photos or video')}</Button>
          <Button variant="secondary" leadingIcon={<Upload size={16} />} onClick={() => go('model')}>{t('Import a model')}</Button>
        </div>
      </div>
      {list.length > 0 && (
        <ul className="lf-wk__thumbs">
          {list.slice(0, 5).map((m, i) => (
            <li key={m.id}><span className="lf-thumb">{m.kind === 'video' ? <Box size={20} aria-hidden /> : <img src={m.url} alt="" />}</span><span className="lf-caption">{m.id === coverId ? t('Cover') : t('Photo {n}', { n: i + 1 })}</span></li>
          ))}
        </ul>
      )}
      <p className="lf-caption">{version ? `${t('3D model v{v}', { v: version })} · ${viewable ? t('Viewable in the browser') : t('Not available for this file')}. ` : ''}{t('If the conversion fails you can still publish with photos.')}</p>
    </section>
  );
}

/** 자료가 하나도 없는 새 작품 */
export function StartCards({ go }: { go: Go }) {
  const t = useT();
  return (
    <section className="lf-wk__start" aria-label={t('Start with')}>
      {([['photos', Images, t('Add photos or video'), t('One photo is enough to publish.')], ['model', Box, t('Import a model'), t('.io or .ldr. Edit other things while it converts.')], ['journal', NotebookPen, t('Start with your ideas'), t('Begin privately in the build journal.')]] as const).map(([key, Icon, name, hint]) => (
        <button key={key} type="button" className="lf-panel" onClick={() => go(key)}><Icon size={22} aria-hidden /><b>{name}</b><span className="lf-caption">{hint}</span></button>
      ))}
    </section>
  );
}
