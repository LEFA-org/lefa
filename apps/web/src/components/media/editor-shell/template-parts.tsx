// Template 모드의 지금 내용 (예전 Quick Create 화면의 부분들을 그대로 옮겼다 — D4 MLQ01 · MLM02). 2단계에서 갤러리(TemplateGallery) · Make it yours가 바꾼다.
// 편집은 모두 껍데기의 edit/apply (같은 이력 · 같은 자동 저장), 미리보기 옮기기는 껍데기의 재생 헤드
import { Box as BoxIcon, ChevronRight, Info } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button, Chip, Dialog, Field, Input, NativeSelect, Switch, useToast } from '@/ui';
import { CameraPanel } from '@/components/media/quick/CameraView';
import { QuickMedia } from '@/components/media/quick/QuickMedia';
import { SizeInput, sizeSource } from '@/components/media/quick/SizeInput';
import { Storyboard } from '@/components/media/quick/Storyboard';
import { BrandApply } from '@/components/media/BrandApply';
import { FrontPicker, frontSideName } from '@/components/media/FrontPicker';
import { StylePicker } from '@/components/media/StylePicker';
import { ASPECT_INFO, BACKGROUNDS, BG_NAME } from '@/lib/media/labels';
import {
  QUICK_BACKGROUNDS, QUICK_BINDINGS, backgroundOf, lengthSeconds, musicOf, setAspect, setBackground, setFrontSide, setMusic, setShown, setWork, shownBindings, type QuickBinding,
} from '@api/lib/media-quick';
import { MEDIA_TEMPLATES, findTemplate, sortedScenes, type MediaAspect, type ProjectSnapshot } from '@api/lib/media-scene';
import { findStyle, styleOf } from '@api/lib/media-scene/style';
import { LENGTH_CONFIG, lengthCustomMaxSecondsFor } from '@api/lib/media-length-config';
import { applyLengthChoice, clampTargetSeconds, hasFullBuild, lengthOf, setFullBuild, type LengthContext } from '@api/lib/media-scene/length-mode';
import { SCENE_LIMITS } from '@api/lib/media-scene';
import { assemblyRegion, canSetBuildFirst, setBuildFirst } from '@api/lib/media-scene/visual-build';
import { buildFirstOf } from '@api/lib/media-scene/templates';
import { useShellContext } from './useShell';
import { TemplateGalleryContent } from './gallery';
import { MovedNote } from './moved-note';
import { LoopBody, hasLoopGroup, loopSummary } from './loop-section';
import { TourBody, TourPicker, hasTourGroup, tourSummary } from './tour-section';
import '@/styles/media-quick.css';
import '@/styles/media-ending.css';
import { sceneName } from '@/lib/media/scene-name';

export const ASPECTS: MediaAspect[] = ['9:16', '4:5', '1:1', '16:9'];
const BINDING_NAME: Record<QuickBinding, string> = { title: 'Work name', creator: 'Creator name', 'part-count': 'Parts count', dimensions: 'Size' };
const hasModelScene = (s: ProjectSnapshot) => s.scenes.some((sc) => sc.kind === 'model');

/**
 * "Build the model first" (쇼케이스 — 템플릿 통합 S2 · 설계 TPL02 · TPL02b): 켜면 실제 단계가 있으면 그 순서로, 없으면 보여주기용 조립(순서는 진짜가 아니라고 말한다),
 * 끄면 완성된 모델의 짧은 컷. 기본은 단계가 있을 때만 켬. 모델을 읽는 동안(변환 중 포함)은 꺼 둔다 — 서브모델 단위로 쌓을지 모델을 봐야 안다.
 * 바꾸면 미리보기를 그 자리 처음으로 + 되돌리기 토스트. 조립 장면이 없는 템플릿 · 모델이 없는 프로젝트에는 보이지 않는다
 */
export function BuildFirst() {
  const { t, s, p, edit, play, ed, modelInfo, modelLoading } = useShellContext();
  const { toast } = useToast();
  const why = `mq-build-why-${useId().replace(/[^A-Za-z0-9-]/g, '')}`;
  if (!p.model || !canSetBuildFirst(s)) return null;
  const on = buildFirstOf(s); const steps = !!p.model.steps;
  const reading = modelLoading || p.model.state === 'converting';
  // 단계 없는 파일은 기본이 짧은 컷 (내보낸 영상에는 "실제 순서가 아니에요" 표시가 없어 지어낸 조립을 기본으로 두지 않는다) — 켜면 모습만 보여 주는 조립
  const line = reading ? t('Reading your model…') : !on ? (steps ? t('Skips the build. Shows quick cuts of the finished model instead.') : t('Your file has no build steps, so this part shows the outside of the model instead of a made-up build.'))
    : steps ? t('Your file has build steps, so bricks arrive in the real order.') : t('Your file has no build steps, so this shows the look, not the real order.');
  return (
    <div className="lf-stack lf-mq-visual" style={{ gap: 4 }} data-testid="build-first-row">
      <Switch label={t('Build the model first')} checked={on} disabled={reading} aria-describedby={why} data-testid="build-first" onChange={(e) => {
        const next = e.currentTarget.checked;
        edit((x) => setBuildFirst(x, next, { hasBuildSteps: steps, model: modelInfo }));
        const at = assemblyRegion(s)?.scenes[0]; if (at) play.seek(at.startFrame);
        toast({ title: next ? t('The model builds first') : t('Quick cuts instead of the build'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } });
      }} />
      <span className="lf-caption" id={why} data-testid="build-first-why">{line}</span>
    </div>
  );
}

/**
 * 카메라 (Quick "Camera" — 편집기 D10, "Camera path"를 바꿨다): 디테일 칸 아래 · 정면 위. 컷을 고르면 미리보기를 그 컷 처음으로, 시점 그림을 누르면 시점 편집.
 * 모델 정보(상자)가 없으면(변환 중 · 읽는 중) 모든 컷은 Auto라고 알린다. 편집은 껍데기의 같은 이력 (자동 저장 · 되돌리기)
 */
export function CameraPathPart() {
  const { s, p, facts, modelInfo, modelLoading, edit, play, phone, files, openCamera, cameraInFineTune, camFocus, clearCamFocus } = useShellContext();
  return <CameraPanel s={s} facts={facts} bounds={modelInfo?.bounds ?? null} loading={modelLoading || p.model?.state === 'converting'} frame={play.frame} files={files}
    apply={(op, key) => edit(op, key)} onEdit={openCamera} onScene={(f) => play.seek(f)} onFineTune={cameraInFineTune} phone={phone} focusSide={camFocus} onFocused={clearCamFocus} />;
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
/**
 * 영상 길이: Auto(기본 — 템플릿이 정한다) · 목표 길이(15 · 30 · 60 · 90초 · 직접 입력) · Manual(타임라인에서 장면 길이를 바꾸면 저절로 — 칩이 보여 줄 뿐 누르는 것은 아니다).
 * Full Build는 조립 장면이 있는 프로젝트에서만: 모든 부품을 차례로 보인다. 렌더 비용 · 기기 한도는 여기서 말하지 않는다 (내보내기 화면이 말한다)
 */
export function LengthPicker() {
  const { t, s, edit, modelInfo, modelLoading, p, files } = useShellContext();
  const len = lengthOf(s); const now = lengthSeconds(s);
  const [custom, setCustom] = useState('');
  const ctx = (): LengthContext => ({
    model: modelInfo, hasBuildSteps: !!p.model?.steps,
    videoSeconds: Object.fromEntries(Object.entries(files).flatMap(([fid, f]) => (f.kind === 'video' && f.durationS ? [[fid, f.durationS] as const] : []))),
  });
  const choose = (c: { mode: 'auto' } | { mode: 'target'; seconds: number }) => edit((x) => applyLengthChoice(x, c, ctx()));
  const busy = modelLoading; // 모델을 읽는 동안은 템플릿을 다시 만들 수 없다
  const customN = Number(custom); const customMax = lengthCustomMaxSecondsFor(s.templateSlug); // 조립 템플릿만 더 길다
  const customOk = custom.trim() !== '' && Number.isFinite(customN) && customN >= SCENE_LIMITS.minTotalSeconds && customN <= customMax;
  const setCustomLength = () => { if (!customOk) return; choose({ mode: 'target', seconds: clampTargetSeconds(customN, s.templateSlug) }); setCustom(''); };
  const inChoices = (LENGTH_CONFIG.targetChoices as readonly number[]).includes(len.seconds ?? -1);
  return (
    <div className="lf-stack" style={{ gap: 8 }}>
      <div className="lf-mq-chips" role="group" aria-label={t('Length')}>
        <Chip selected={len.mode === 'auto'} disabled={busy} onClick={() => { if (len.mode !== 'auto') choose({ mode: 'auto' }); }}>{t('Auto')}</Chip>
        {LENGTH_CONFIG.targetChoices.map((n) => <Chip key={n} selected={len.mode === 'target' && len.seconds === n} disabled={busy} onClick={() => choose({ mode: 'target', seconds: n })}>{t('{n} s', { n })}</Chip>)}
        {len.mode === 'target' && !inChoices && <Chip selected disabled>{t('{n} s', { n: len.seconds ?? now })}</Chip>}
        {len.mode === 'manual' && <Chip selected disabled>{t('Manual')} · {t('{n} s', { n: now })}</Chip>}
      </div>
      <div className="lf-row" style={{ gap: 8, alignItems: 'end' }}>
        <Field label={t('Custom length (seconds)')}>
          <Input type="number" inputMode="numeric" min={SCENE_LIMITS.minTotalSeconds} max={customMax} value={custom} placeholder={String(now)} data-testid="mi-length-custom"
            onChange={(e) => setCustom(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter') setCustomLength(); }} />
        </Field>
        <Button type="button" variant="secondary" disabled={busy || !customOk} onClick={setCustomLength} data-testid="mi-length-custom-set">{t('Set length')}</Button>
      </div>
      <span className="lf-caption" data-testid="mi-length-caption">{len.mode === 'auto' ? t('The length is set to fit the template.') : len.mode === 'manual' ? t('You changed scene lengths. Pick Auto or a length to let the template set it again.') : t('The scenes are fitted to this length.')}</span>
      {hasFullBuild(s) && (
        <Switch label={t('Full Build')} checked={!!len.fullBuild} disabled={busy} data-testid="mi-length-fullbuild"
          onChange={(e) => { const on = e.currentTarget.checked; edit((x) => setFullBuild(x, on, ctx())); }} />
      )}
      {hasFullBuild(s) && <span className="lf-caption">{t('Show every part, one after another.')}</span>}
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

/** 모델의 앞 (영상 연출 3.1-3): 고르면 미리보기를 첫 3D 장면의 처음으로 — 시작 각도가 바로 보인다.
 *  top = Make it yours 맨 위 줄 (데스크톱 오른쪽 열 · 폰 Template 시트): 아직 고르지 않았으면 제목 옆에 "Check the front" 표시 (막지 않는다) */
export function Front({ compact, top }: { compact?: boolean; top?: boolean }) {
  const { t, s, edit, play, image } = useShellContext();
  const id = top ? 'mq-front-top' : compact ? 'mq-front-sheet' : 'mq-front';
  const unset = s.direction?.frontYawDeg == null;
  return (
    <div className="lf-stack" style={{ gap: 6 }} data-testid={top ? 'mi-front' : undefined}>
      {top ? (
        <div className="lf-v3-front__head">
          <h3 id={id} className="lf-mq-h">{t('Which side is the front?')}</h3>
          {unset && <span className="lf-v3-front__check" data-testid="front-check">{t('Check the front')}</span>}
        </div>
      ) : compact ? <h3 id={id} className="lf-mq-h">{t('Which side is the front?')}</h3> : null}
      <FrontPicker snapshot={s} labelledBy={id} onPick={(side) => {
        edit((x) => setFrontSide(x, side));
        const first = sortedScenes(s.scenes).find((sc) => sc.kind === 'model'); if (first) play.seek(first.startFrame);
      }} />
      <span className="lf-caption">{image ? t('The image shows this side, seen at an angle.') : t('The video opens on this side, seen at an angle.')}</span>
    </div>
  );
}

/** 앞면 줄: Make it yours 맨 위 (5묶음 · 여섯 묶음보다 위) · 폰은 Template 시트 맨 위. 모델이 있는 영상 프로젝트에만 — 앞이 틀리면 모든 템플릿의 첫 장면 구도가 틀어진다 */
export function FrontRow() {
  const sh = useShellContext();
  if (sh.image || !hasModelScene(sh.s)) return null;
  return <section className="lf-v3-front" aria-label={sh.t('Which side is the front?')}><Front top /></section>;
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
export type TemplateSheet = 'template' | 'format' | 'length' | 'scenes' | 'tour' | 'front' | 'style' | 'text' | 'music' | 'photos' | 'photolist' | 'loop'
  /** 템플릿 개편 S2(makeV3)의 폰 시트: Motion 탭 · More 탭과 그 안의 줄 */
  | 'motion' | 'more' | 'highlights' | 'branding' | 'details';
export function TemplatePhone({ sheet, setSheet }: { sheet: TemplateSheet | null; setSheet: (s: TemplateSheet | null) => void }) {
  const sh = useShellContext(); const { t, s, files, suggested, style } = sh;
  const shown = shownBindings(s);
  const textLine = QUICK_BINDINGS.filter((b) => shown[b]).map((b) => t(BINDING_NAME[b])).join(', ') || t('None');
  const music = musicOf(s);
  // 모델 투어의 클로즈업 고르기 (TPLM02): Tour 시트를 닫고 바닥 시트 하나로 연다 — 시트 위에 시트를 겹치지 않는다. 닫으면 Tour 시트로 돌아간다
  const [picking, setPicking] = useState<number | null>(null);
  const now = findTemplate(s.templateSlug ?? '');
  const rows: [TemplateSheet, string, string][] = [
    ['format', t('Aspect ratio'), s.aspect], ['length', t('Length'), t('{n} s', { n: lengthSeconds(s) })],
    ['scenes', t('Scenes'), sortedScenes(s.scenes).map((x) => sceneName(t, x)).join(', ')],
    ...(hasTourGroup(sh) ? [['tour', t('Tour'), tourSummary(sh) ?? t('Whole model only')] as [TemplateSheet, string, string]] : []),
    ...(hasLoopGroup(sh) ? [['loop', t('Loop'), loopSummary(sh)] as [TemplateSheet, string, string]] : []),
    ...(hasModelScene(s) ? [['front', t('Front of the model'), frontSideName(t, s)] as [TemplateSheet, string, string]] : []),
    ['style', t.ctx('Style', 'video'), t(findStyle(styleOf(s))?.name ?? 'None')],
    ['text', t('Text'), textLine], ['music', t('Music'), music ? files[music]?.name || t('On') : t('None')],
  ];
  const sheetBody: Record<TemplateSheet, ReactNode> = {
    motion: null, more: null, highlights: null, branding: null, details: null, // 템플릿 개편 S2(makeV3)의 시트는 makeit-v3.tsx
    photos: null, photolist: null, // 사진 템플릿의 시트는 makeit.tsx의 MakeItSheet (실물 창작자 P1)
    template: <><TemplateGalleryContent sh={sh} />{hasLoopGroup(sh) && <><h3 className="lf-mq-h">{t('Loop')}</h3><LoopBody /></>}</>, // 루프는 템플릿을 고른 그 자리에서 Variant도 바꾼다 (휴대폰 아래 탭 Template)
    format: <AspectPicker />, length: <LengthPicker />, text: <TextFields compact />,
    scenes: <StoryboardPart compact />,
    front: <Front compact />, tour: <TourBody onChange={(spot) => { setSheet(null); setPicking(spot); }} />,
    style: <StylePicker snapshot={s} suggested={suggested} onPick={style.pick} />,
    loop: <LoopBody />,
    music: <><MusicPicker /><h3 className="lf-mq-h">{t('Background')}</h3><Backgrounds /></>,
  };
  const titleOf = (k: TemplateSheet) => (k === 'template' ? t('Template') : rows.find((r) => r[0] === k)?.[1] ?? '');
  return <>
    <h2 className="lf-mq-h">{now ? t('Template · {name}', { name: t(now.name) }) : t('Template')}</h2>
    <MovedNote />
    <TemplateGalleryContent sh={sh} />
    <BuildFirst />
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
    {picking !== null && <TourPicker spot={picking} onClose={() => { setPicking(null); setSheet('tour'); }} />}
  </>;
}
