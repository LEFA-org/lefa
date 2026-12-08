// Template 모드의 지금 내용 (예전 Quick Create 화면의 부분들을 그대로 옮겼다 — D4 MLQ01 · MLM02). 2단계에서 갤러리(TemplateGallery) · Make it yours가 바꾼다.
// 편집은 모두 껍데기의 edit/apply (같은 이력 · 같은 자동 저장), 미리보기 옮기기는 껍데기의 재생 헤드
import { Box as BoxIcon, ChevronRight, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, Chip, Dialog, Field, Input, NativeSelect, Switch, useToast } from '@/ui';
import { DetailSpots } from '@/components/media/quick/DetailSpots';
import { QuickMedia } from '@/components/media/quick/QuickMedia';
import { SizeInput, sizeSource } from '@/components/media/quick/SizeInput';
import { Storyboard } from '@/components/media/quick/Storyboard';
import { PURPOSE_NAME, previewOf } from '@/components/media/Templates';
import { BrandApply } from '@/components/media/BrandApply';
import { FrontPicker, frontSideName } from '@/components/media/FrontPicker';
import { StylePicker } from '@/components/media/StylePicker';
import { ASPECT_INFO, BACKGROUNDS, BG_NAME } from '@/lib/media/labels';
import {
  QUICK_BACKGROUNDS, QUICK_BINDINGS, QUICK_LENGTHS, backgroundOf, lengthSeconds, musicOf, setAspect, setBackground, setFrontSide, setLength, setMusic, setShown, setWork, shownBindings, type QuickBinding,
} from '@api/lib/media-quick';
import { MEDIA_TEMPLATES, detailSlots, findTemplate, sortedScenes, type MediaAspect, type ProjectSnapshot } from '@api/lib/media-scene';
import { findStyle, styleOf } from '@api/lib/media-scene/style';
import { assemblyRegion, canSetVisualBuild, setVisualBuild } from '@api/lib/media-scene/visual-build';
import { visualBuildOf } from '@api/lib/media-scene/templates';
import { useShellContext } from './useShell';
import '@/styles/media-quick.css';
import '@/styles/media-ending.css';

export const ASPECTS: MediaAspect[] = ['9:16', '4:5', '1:1', '16:9'];
const BINDING_NAME: Record<QuickBinding, string> = { title: 'Work name', creator: 'Creator name', 'part-count': 'Parts count', dimensions: 'Size' };
const hasModelScene = (s: ProjectSnapshot) => s.scenes.some((sc) => sc.kind === 'model');

/**
 * 템플릿 카드 (그림은 실제 렌더 — Templates.tsx와 같은 것). 조립 소개(Assembly Preview)는 파일에 실제 조립 단계가 있을 때만 고를 수 있다 —
 * 없으면 누를 수 없고 이유를 적는다 (순서를 만들지 않는다)
 */
export function TemplateCards({ row }: { row?: boolean }) {
  const { t, s, p, pick } = useShellContext();
  const noSteps = !p.model?.steps;
  return (
    <ul className="lf-mq-tpls" data-row={row || undefined} aria-label={t('Templates')}>
      {MEDIA_TEMPLATES.map((tpl) => {
        const img = previewOf(tpl.slug, 'card'); const on = s.templateSlug === tpl.slug;
        const off = !on && tpl.needs.some((n) => n.kind === 'build-steps' && !n.optional) && noSteps;
        const why = `mq-tpl-why-${tpl.slug}`;
        return (
          <li key={tpl.slug}>
            <button type="button" className="lf-mq-tpl" aria-pressed={on} disabled={off} aria-describedby={off ? why : undefined} data-slug={tpl.slug} onClick={() => pick(tpl.slug)}>
              <span className="lf-mq-tpl__shot">{img && <img src={img} alt="" loading="lazy" width={540} height={675} />}</span>
              <b>{t(tpl.name)}</b>
              {off ? <span className="lf-caption" id={why}>{t('Needs build steps in the file')}</span> : !row && <span className="lf-caption">{t(tpl.tagline)}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "Show a visual build (not the real order)" (영상 연출 3.5): 실제 조립 단계가 없는 모델의 조립 장면 — 끄면(기본) 외관 몽타주, 켜면 아래 → 위로 쌓기.
 * 바꾸면 미리보기를 그 자리 처음으로 + 되돌리기 토스트. 단계가 있는 파일 · 조립 장면이 없는 템플릿에는 보이지 않는다
 */
export function VisualBuild() {
  const { t, s, p, edit, play, ed } = useShellContext();
  const { toast } = useToast();
  if (!p.model || !canSetVisualBuild(s, !!p.model.steps)) return null;
  const on = visualBuildOf(s);
  return (
    <div className="lf-stack lf-mq-visual" style={{ gap: 4 }}>
      <Switch label={t('Show a visual build (not the real order)')} checked={on} aria-describedby="mq-visual-why" data-testid="visual-build" onChange={(e) => {
        const next = e.currentTarget.checked;
        edit((x) => setVisualBuild(x, next));
        const at = assemblyRegion(s)?.scenes[0]; if (at) play.seek(at.startFrame);
        toast({ title: next ? t('Visual build on') : t('Visual build off'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } });
      }} />
      <span className="lf-caption" id="mq-visual-why">{on ? t('Bricks land from the bottom up. Your file has no build steps, so this shows the look, not the real order.')
        : t('Your file has no build steps, so this part shows the outside of the model instead of a made-up build.')}</span>
    </div>
  );
}

/** 디테일 칸 (디렉터 템플릿만) — 고르면 미리보기를 그 장면 처음으로 */
export function Spots() {
  const { s, facts, modelLoading, edit, play } = useShellContext();
  return <DetailSpots s={s} facts={facts} loading={modelLoading} apply={(r) => edit(() => r)} onScene={(f) => play.seek(f)} />;
}

/** 목적 칩 (Blank 포함) */
export function PurposeChips() {
  const { t, s, pick } = useShellContext();
  const tpl = findTemplate(s.templateSlug ?? '');
  return (
    <div className="lf-mq-chips" role="group" aria-label={t('What is it for?')}>
      {MEDIA_TEMPLATES.filter((x) => !x.director).map((x) => <Chip key={x.slug} selected={!tpl?.director && tpl?.purpose === x.purpose} aria-pressed={!tpl?.director && tpl?.purpose === x.purpose} onClick={() => pick(x.slug)}>{t(PURPOSE_NAME[x.purpose])}</Chip>)}
      <Chip selected={!s.templateSlug} aria-pressed={!s.templateSlug} onClick={() => pick('blank')}>{t('Blank')}</Chip>
    </div>
  );
}

/** 휴대폰 시트의 비율 칩 (데스크톱 Template 모드는 미리보기 아래 한 곳) */
export function AspectPicker() {
  const { t, s, edit } = useShellContext();
  return (
    <div className="lf-mq-chips" role="group" aria-label={t('Aspect ratio')}>
      {ASPECTS.map((a) => <Chip key={a} selected={s.aspect === a} onClick={() => edit((x) => setAspect(x, a))}>{a} · {t(ASPECT_INFO[a].name)}</Chip>)}
    </div>
  );
}
export function LengthPicker() {
  const { t, s, edit } = useShellContext();
  const now = lengthSeconds(s);
  return (
    <div className="lf-mq-chips" role="group" aria-label={t('Length')}>
      {QUICK_LENGTHS.map((n) => <Chip key={n} selected={now === n} onClick={() => edit((x) => setLength(x, n))}>{t('{n} s', { n })}</Chip>)}
      {!(QUICK_LENGTHS as readonly number[]).includes(now) && <Chip selected disabled>{t('{n} s', { n: now })}</Chip>}
    </div>
  );
}

/** 작품 정보 글자: 이름 · 창작자 이름 고치기 + 영상에 보일지 */
export function TextFields({ compact }: { compact?: boolean }) {
  const { t, s, p, edit, ed, bounds } = useShellContext();
  const shown = shownBindings(s);
  const has = { title: !!s.work.title, creator: !!s.work.creator, 'part-count': !!s.work.partCount, dimensions: sizeSource(s, bounds) !== 'none' } satisfies Record<QuickBinding, boolean>;
  return (
    <div className="lf-stack" style={{ gap: 10 }}>
      <Field label={t('Work name')}><Input value={s.work.title ?? ''} maxLength={120} onChange={(e) => { const v = e.currentTarget.value; edit((x) => setWork(x, { title: v }), 'work-title'); }} placeholder={p.model?.title ?? ''} /></Field>
      <Field label={t('Creator name')}><Input value={s.work.creator ?? ''} maxLength={120} onChange={(e) => { const v = e.currentTarget.value; edit((x) => setWork(x, { creator: v }), 'work-creator'); }} /></Field>
      <ul className="lf-mq-shows" aria-label={t('Show in the video')}>
        {QUICK_BINDINGS.map((b) => (
          <li key={b}>
            <Switch label={t(BINDING_NAME[b])} checked={shown[b]} onChange={(e) => { const on = e.currentTarget.checked; edit((x) => setShown(x, b, on)); }} />
            {b === 'dimensions' ? <SizeInput s={s} bounds={bounds} edit={edit} {...(compact ? { compact } : {})} />
              : !has[b] && <span className="lf-caption">{b === 'part-count' ? t('Not known for this file.') : t('Empty. Type it in above to show it.')}</span>}
          </li>
        ))}
      </ul>
      {/* 브랜드 프리셋 (ML-105): 색 · 글자 모양 · 로고 · 끝맺는 말을 한 번에 */}
      <BrandApply snapshot={s} compact={compact} run={(f) => ed.apply(f)} />
    </div>
  );
}

export function MusicPicker() {
  const { t, s, edit, files } = useShellContext();
  const audio = Object.entries(files).filter(([, f]) => f.kind === 'audio');
  return (
    <div className="lf-stack" style={{ gap: 6 }}>
      <NativeSelect aria-label={t('Music')} value={musicOf(s) ?? ''} onChange={(e) => { const v = e.currentTarget.value || null; edit((x) => setMusic(x, v)); }}>
        <option value="">{t('No music')}</option>
        {audio.map(([id, f]) => <option key={id} value={id}>{f.name || t('Music')}</option>)}
      </NativeSelect>
      {!audio.length && <span className="lf-caption">{t('Add music you own or have permission to use in the Advanced editor.')}</span>}
    </div>
  );
}

export function Backgrounds() {
  const { t, s, edit } = useShellContext();
  const now = backgroundOf(s);
  return (
    <div className="lf-mq-swatches" role="radiogroup" aria-label={t('Background')}>
      {QUICK_BACKGROUNDS.map((b) => (
        <button key={b} type="button" role="radio" aria-checked={now === b} aria-label={t(BG_NAME[b])} title={t(BG_NAME[b])} className="lf-mq-swatch" style={{ background: BACKGROUNDS[b].swatch }} onClick={() => edit((x) => setBackground(x, b))} />
      ))}
    </div>
  );
}

/** 모델의 앞 (영상 연출 3.1-3): 고르면 미리보기를 첫 3D 장면의 처음으로 — 시작 각도가 바로 보인다 */
export function Front({ compact }: { compact?: boolean }) {
  const { t, s, edit, play } = useShellContext();
  const id = compact ? 'mq-front-sheet' : 'mq-front';
  return (
    <div className="lf-stack" style={{ gap: 6 }}>
      {compact ? <h3 id={id} className="lf-mq-h">{t('Which side is the front?')}</h3> : null}
      <FrontPicker snapshot={s} labelledBy={id} onPick={(side) => {
        edit((x) => setFrontSide(x, side));
        const first = sortedScenes(s.scenes).find((sc) => sc.kind === 'model'); if (first) play.seek(first.startFrame);
      }} />
      <span className="lf-caption">{t('The video opens on this side, seen at an angle.')}</span>
    </div>
  );
}

export function Content() {
  const { t, p, files, ed } = useShellContext();
  const m = p.model;
  return <>
    {m && (
      <div className="lf-mq-content">
        <span className="lf-mq-content__icon" aria-hidden><BoxIcon size={18} /></span>
        <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{m.title}</b>
          <span className="lf-caption">{[m.version ? t('3D model v{n}', { n: m.version }) : t('3D model'), t('read-only copy')].join(' · ')}</span></span>
      </div>
    )}
    <QuickMedia projectId={p.id} files={files} q={ed} />
  </>;
}

export function StoryboardPart({ compact }: { compact?: boolean }) {
  const { s, edit, preview, files, p } = useShellContext();
  return <Storyboard s={s} edit={edit} preview={preview} files={files} cover={p.cover} {...(compact ? { compact } : {})} />;
}

export { hasModelScene };

/** 휴대폰 Template 모드 (MLM02): 템플릿 줄 · 설정 줄(아래 시트) · "더 고치려면" 안내. 아래 탭 줄(EDM01)은 같은 시트를 연다 */
export type TemplateSheet = 'template' | 'format' | 'length' | 'scenes' | 'spots' | 'front' | 'style' | 'text' | 'music';
export function TemplatePhone({ sheet, setSheet }: { sheet: TemplateSheet | null; setSheet: (s: TemplateSheet | null) => void }) {
  const sh = useShellContext(); const { t, s, files, suggested, style } = sh;
  const shown = shownBindings(s);
  const textLine = QUICK_BINDINGS.filter((b) => shown[b]).map((b) => t(BINDING_NAME[b])).join(', ') || t('None');
  const music = musicOf(s);
  const spots = detailSlots(s);
  const rows: [TemplateSheet, string, string][] = [
    ['format', t('Aspect ratio'), s.aspect], ['length', t('Length'), t('{n} s', { n: lengthSeconds(s) })],
    ['scenes', t('Scenes'), sortedScenes(s.scenes).map((x) => t(x.name)).join(', ')],
    ...(spots.length ? [['spots', t('Detail spots'), spots.filter((x) => x.on).map((x) => x.chosen?.name ?? t('Detail {n}', { n: x.spot + 1 })).join(', ') || t('None')] as [TemplateSheet, string, string]] : []),
    ...(hasModelScene(s) ? [['front', t('Front of the model'), frontSideName(t, s)] as [TemplateSheet, string, string]] : []),
    ['style', t.ctx('Style', 'video'), t(findStyle(styleOf(s))?.name ?? 'None')],
    ['text', t('Text'), textLine], ['music', t('Music'), music ? files[music]?.name || t('On') : t('None')],
  ];
  const sheetBody: Record<TemplateSheet, ReactNode> = {
    template: <><TemplateCards /><VisualBuild /></>,
    format: <AspectPicker />, length: <LengthPicker />, text: <TextFields compact />,
    scenes: <StoryboardPart compact />,
    front: <Front compact />, spots: <Spots />,
    style: <StylePicker snapshot={s} suggested={suggested} onPick={style.pick} />,
    music: <><MusicPicker /><h3 className="lf-mq-h">{t('Background')}</h3><Backgrounds /></>,
  };
  const titleOf = (k: TemplateSheet) => (k === 'template' ? t('Template') : rows.find((r) => r[0] === k)?.[1] ?? '');
  return <>
    <h2 className="lf-mq-h">{t('Template')}</h2>
    <TemplateCards row />
    <VisualBuild />
    <ul className="lf-mq-rows">
      {rows.map(([k, label, value]) => (
        <li key={k}><button type="button" onClick={() => setSheet(k)} aria-haspopup="dialog">
          <span>{label}</span><span className="lf-mq-rows__value"><span className="lf-clamp1">{value}</span><ChevronRight size={16} aria-hidden /></span>
        </button></li>
      ))}
    </ul>
    <div className="lf-mq-more">
      <Info size={18} aria-hidden />
      <span className="lf-stack" style={{ gap: 4 }}><b>{t('Need more control?')}</b><span className="lf-caption">{t('The full timeline works best on a computer. Open this project there to use it.')}</span></span>
    </div>
    {sheet && (
      <Dialog open onOpenChange={(o) => { if (!o) setSheet(null); }} title={titleOf(sheet)} closeLabel={t('Close')} className="lf-mq-sheet"
        footer={<Button variant="primary" fullWidth onClick={() => setSheet(null)}>{t('Done')}</Button>}>
        {sheetBody[sheet]}
      </Dialog>
    )}
  </>;
}
