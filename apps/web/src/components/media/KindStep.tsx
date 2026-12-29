// 새 프로젝트 2단계 = "새로 만들기" (Media Lab v3.1 · 시안 06 · 07 · M05): 고른 자료를 위에 두고, 그 자료로 할 수 있는 것부터 최대 2개. 고르면 바로 초안을 만든다.
// "모든 형식"은 영상 · 사진 · 카드뉴스 · 웹 투어 — 데스크톱은 펼쳐 검색하고, 휴대폰은 묶음마다 여닫는다. 자료가 없는 형식은 이유와 해결 동작을 함께 보여준다.
// 이름 · 화면비 · 저장한 킷을 먼저 정하고 싶으면 묶음의 "직접 설정하기"로 Setup에 간다
import { ArrowLeft, ArrowRight, Box, ChevronDown, ChevronRight, ChevronUp, GalleryHorizontal, Globe, Image as ImageIcon, Info, Play, RefreshCw, Search, Sparkles, Video } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { Button, IconButton, Input } from 'ultima-ds';
import '@/styles/media-v31-entry.css';
import { useT } from '@/lib/i18n';
import { FIX_LABEL, missingSteps, type EntryFormat, type Example, type FixAction, type FormatItem, type Material } from '@api/lib/media-recommend';

export type SourceCard = { thumb: string | null; name: string; meta: string };

const GROUP: Record<EntryFormat, { label: string; summary: string; icon: typeof Video }> = {
  video: { label: 'Video', summary: 'Story · Finished work · Looping', icon: Video },
  photo: { label: 'Photo', summary: 'Cover · Reels cover · Thumbnail', icon: ImageIcon },
  carousel: { label: 'Card news', summary: 'Whole and details · 4:5, 1:1', icon: GalleryHorizontal },
  tour: { label: 'Web tour', summary: 'Viewpoint tour', icon: Globe },
};
/** 휴대폰 화면 (시안 M05) */
function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    const q = window.matchMedia('(max-width: 760px)'); const on = () => setNarrow(q.matches);
    on(); q.addEventListener('change', on); return () => q.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function KindStep({ source, material, examples, catalog, heading, busy, waiting, error, onBack, onChange, onPick, onFix, onSetup }: {
  source: SourceCard; material: Material; examples: Example[]; catalog: { format: EntryFormat; items: FormatItem[] }[]; heading: RefObject<HTMLHeadingElement | null>;
  busy: boolean; waiting: boolean; error: string | null; onBack: () => void; onChange: () => void; onPick: (e: Example | FormatItem) => void; onFix: (a: FixAction) => void; onSetup: (kind: 'video' | 'image') => void;
}) {
  const t = useT(); const narrow = useNarrow();
  const [all, setAll] = useState(false); const [open, setOpen] = useState<EntryFormat | null>(null); const [query, setQuery] = useState('');
  const off = busy || waiting;
  const noSteps = missingSteps(material);
  const onePhoto = material.photos === 1 && material.model === 'none';
  const q = query.trim().toLowerCase();
  const found = !q ? catalog : catalog.map((g) => ({ ...g, items: g.items.filter((i) => [i.name, i.sub, i.keywords, GROUP[g.format].label].some((s) => t(s).toLowerCase().includes(q))) })).filter((g) => g.items.length > 0);

  const art = (e: Example) => (
    <span className="lf-mrec__art" data-format={e.format} aria-hidden>
      <span className="lf-mrec__frame">
        {source.thumb ? <img src={source.thumb} alt="" /> : <Box size={22} />}
        {e.format === 'video' && <span className="lf-mrec__play"><Play size={16} /></span>}
        {e.format === 'tour' && [1, 2, 3].map((n) => <i key={n} className="lf-mrec__region" data-n={n}><b>{n}</b></i>)}
      </span>
    </span>
  );
  const item = (i: FormatItem) => (i.block || i.soon ? (
    <div key={i.id} className="lf-mfmt__item" data-off data-testid="mv2-format-off" data-item={i.id}>
      <b>{t(i.name)}</b>
      <span className="lf-caption">{i.block ? t(i.block.reason) : t('Coming soon')}</span>
      {i.block && <button type="button" className="lf-mfmt__fix" disabled={off} onClick={() => onFix(i.block!.action)}>{t(FIX_LABEL[i.block.action])}<ArrowRight size={14} aria-hidden /></button>}
    </div>
  ) : (
    <button type="button" key={i.id} className="lf-mfmt__item" data-testid="mv2-format" data-item={i.id} disabled={off} onClick={() => onPick(i)}>
      <b>{t(i.name)}</b><span className="lf-caption">{t(i.sub)}</span>
    </button>
  ));
  const items = (g: { format: EntryFormat; items: FormatItem[] }) => (
    <>
      {g.items.map(item)}
      {(g.format === 'video' || g.format === 'photo') && !q && (
        <Button variant="ghost" size="sm" disabled={off} onClick={() => onSetup(g.format === 'video' ? 'video' : 'image')} data-testid={g.format === 'video' ? 'mv2-setup-video' : 'mv2-setup-image'}>{t('Set it up myself')}</Button>
      )}
    </>
  );

  return (
    <div className="lf-mnewk" data-testid="mv2-step2">
      <div className="lf-mnewk__head">
        {narrow && <IconButton variant="ghost" aria-label={t('Back')} icon={<ArrowLeft size={20} />} onClick={onBack} />}
        <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('Make something new')}</h1>
      </div>
      {!narrow && <p className="lf-muted lf-mnewk__sub">{t('Here’s what you can make from what you picked, first. You can change the format any time.')}</p>}

      <section className="lf-mnewk__source" aria-label={t('Source')} data-testid="mv2-source-card">
        <span className="lf-mnewk__thumb">{source.thumb ? <img src={source.thumb} alt="" /> : <Box size={20} aria-hidden />}</span>
        <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{source.name}</b><span className="lf-caption lf-clamp1">{source.meta}</span></span>
        <Button variant="secondary" size="sm" leadingIcon={narrow ? undefined : <RefreshCw size={14} />} onClick={onChange}>{narrow ? t('Change') : t('Change source')}</Button>
      </section>

      {examples.length > 0 && (
        <>
          <h2 className="lf-mnewk__h2">{narrow ? t('Start with these') : onePhoto ? t('With this photo, start with these') : t('With this, start with these')}</h2>
          <div className="lf-mrecs" data-testid="mv2-examples">
            {examples.map((e, i) => {
              const soon = e.format === 'tour';
              return (
                <article key={e.id} className="lf-mrec" data-first={i === 0 || undefined} data-soon={soon || undefined}>
                  {art(e)}
                  <div className="lf-mrec__body">
                    <div className="lf-mrec__name"><h3>{t(e.name)}</h3>{i === 0 && <span className="lf-mrec__reco"><Sparkles size={14} aria-hidden />{t('Recommended')}</span>}</div>
                    <p>{t(narrow ? e.short : e.description)}</p>
                    <div className="lf-mrec__foot">
                      {!narrow && <span className="lf-caption">{t(e.meta)}</span>}
                      {narrow && soon && <span className="lf-caption">{t('Coming soon')}</span>}
                      <Button className="lf-mrec__go" variant={i === 0 ? 'primary' : 'secondary'} trailingIcon={<ArrowRight size={16} />} disabled={off || soon} onClick={() => onPick(e)}
                        data-testid="mv2-example" data-example={e.id} data-format={e.format} aria-label={t('{action}: {name}', { action: t(soon ? 'Coming soon' : 'Open draft'), name: t(e.name) })}>{t(soon ? 'Coming soon' : 'Open draft')}</Button>
                    </div>
                  </div>
                  {narrow && !soon && <ChevronRight className="lf-mrec__chev" size={20} aria-hidden />}
                </article>
              );
            })}
          </div>
        </>
      )}
      {waiting && <p className="lf-muted" role="status">{t('Loading photos…')}</p>}
      {noSteps && (
        <p className="lf-row lf-row--wrap lf-caption" style={{ gap: 8 }}><Info size={14} aria-hidden /><span>{t(noSteps.reason)}</span>
          <Button size="sm" variant="secondary" disabled={off} onClick={() => onFix(noSteps.action)}>{t(FIX_LABEL[noSteps.action])}</Button></p>
      )}
      {error && <p className="lf-field-error" role="alert">{error}</p>}

      {narrow ? (
        <>
          <h2 className="lf-mnewk__h2">{t('All formats')}</h2>
          <div className="lf-macc">
            {catalog.map((g) => {
              const { label, summary, icon: Icon } = GROUP[g.format]; const on = open === g.format;
              return (
                <section key={g.format} className="lf-macc__item">
                  <button type="button" className="lf-macc__head" aria-expanded={on} onClick={() => setOpen(on ? null : g.format)} data-testid={`mv2-group-${g.format}`}>
                    <Icon size={20} aria-hidden />
                    <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b>{t(label)}</b><span className="lf-caption lf-clamp1">{t(summary)}</span></span>
                    {on ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
                  </button>
                  {on && <div className="lf-macc__body">{items(g)}</div>}
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
            <Button variant="secondary" leadingIcon={all ? <ChevronUp size={16} /> : <ChevronDown size={16} />} aria-expanded={all} onClick={() => { setAll(!all); setQuery(''); }} data-testid="mv2-all-formats">{all ? t('Hide all formats') : t('See all formats')}</Button>
            {all
              ? <span className="lf-mfmt__search"><Search size={16} aria-hidden /><Input type="search" value={query} onChange={(e) => setQuery(e.currentTarget.value)} aria-label={t('Search formats')} placeholder={t('Search by reels, poster or carousel')} /></span>
              : <span className="lf-caption">{t('Video · Photo · Card news · Web tour')}</span>}
          </div>
          {all && (
            <div className="lf-mfmt" data-testid="mv2-catalog">
              {found.map((g) => {
                const { label, icon: Icon } = GROUP[g.format];
                return (
                  <section key={g.format} className="lf-mfmt__group" aria-label={t(label)} data-format={g.format}>
                    <h3><Icon size={18} aria-hidden />{t(label)}</h3>
                    {items(g)}
                  </section>
                );
              })}
              {found.length === 0 && <p className="lf-muted" role="status">{t('No format matches that search.')}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
