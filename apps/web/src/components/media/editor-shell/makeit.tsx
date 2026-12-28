// Template 모드의 오른쪽 360: "Make it yours" (D5 ED01 · ED02 Look 펼침 · ED03 Words 펼침 · EDM02/03 폰 시트 · 템플릿 통합 TPL02).
// 접히는 묶음 (템플릿 고유 묶음 — 쇼케이스는 Build — 가 맨 위, 그 아래 Words · Look · Sound · Format · Details) + 위의 모델 카드(+ 옛 프로젝트 안내) + 아래 Fine-tune 단추.
// 닫힌 머리글에 지금 값을 한 줄로 보이고, 펼친 묶음 하나를 localStorage에 기억한다 (try/catch).
// 편집은 전부 옛 연산 그대로: setWork · setShown · setProjectBackground · applyStyle(useStylePick) · setMusic · setLength · setFrontSide · 디테일 칸 · setBuildFirst.
import { Box as BoxIcon, ChevronDown, CircleHelp, Crosshair, Hammer, Info, Layers, Music, Palette, RectangleHorizontal, Repeat, Route, Stamp, Type, WandSparkles } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Button, Dialog, Input, SegmentedControl, Switch } from '@/ui';
import { NumberField } from '@/components/media/editor/fields';
import Link from '@/components/Link';
import { QuickMedia } from '@/components/media/quick/QuickMedia';
import { SizeInput, sizeSource } from '@/components/media/quick/SizeInput';
import { ImageView } from './image-view';
import { outputSize } from '@api/lib/media-layout';
import { AspectPicker, BuildFirst, CameraPathPart, Front, FrontRow, LengthPicker, hasModelScene } from './template-parts';
import { TourBody, hasTourGroup, tourSummary } from './tour-section';
import { LoopBody, hasLoopGroup, loopSummary } from './loop-section';
import { MovedNote } from './moved-note';
import { BuildSection } from './build-section';
import { BrandApply } from '@/components/media/BrandApply';
import { StylePicker } from '@/components/media/StylePicker';
import { AssetUploadButton, useAssetUpload } from '@/components/media/AssetUpload';
import { textFormatter } from '@/lib/media/text-format';
import { BACKGROUNDS, BG_NAME } from '@/lib/media/labels';
import { LightingRows } from '@/components/media/editor/LightingControls';
import { RetouchBody, retouchSummary } from './retouch-panel';
import { BackgroundPhotoRows } from './background-photo';
import { versionSwitchable } from '@/lib/media/model-version';
import { AUDIO_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { AUDIO_ACCEPT, AUDIO_FULL, AUDIO_MAX_MB, AUDIO_NOTE, AUDIO_PER_PROJECT } from '@api/lib/media-project-config';
import { addElement, buildFirstOf, carouselSlides, findTemplate, timelapseOf, hasManualSize, modelSize, resolveTemplateSlug, sizeUnitOf, sortedScenes, backgroundScope, updateScene, type Clip, type MediaBackground, type ProjectSnapshot } from '@api/lib/media-scene';
import { assemblyRegion, canSetBuildFirst } from '@api/lib/media-scene/visual-build';
import { QUICK_BINDINGS, backgroundOf, endingLineOf, lengthSeconds, musicOf, setBackground, setMusic, setShown, setWork, shownBindings, type QuickBinding } from '@api/lib/media-quick';
import { CTA_TRACK } from '@api/lib/media-scene/ending';
import { findStyle, styleOf } from '@api/lib/media-scene/style';
import { ClosingLine } from './closing-line';
import { ImagePhoto, imageSizeLine } from './image-parts';
import { PhotoSourceCard } from './photo-source-card';
import { BeforeAfterBody, PhotoSourceRow, PhotosSheetBody, TimelapseBody, isPhotoProject, photoGroupIcon, photoGroupName, photoSummary } from './photo-parts';
import { CreditLine, FinalBrickBody, FocusBody } from './photo-p2-parts';
import { StepsBody } from './photo-p3-parts';
import { useShellContext, type Shell } from './useShell';
import { makeV3 } from './tplv3';
import { MakeItYoursV3, MakeItSheetV3 } from './makeit-v3';
import '@/styles/media-d5-makeit.css';
import '@/styles/media-quick.css';
import '@/styles/media-tplmerge.css';
import { sceneName } from '@/lib/media/scene-name';

/** 디자인 ED02의 스와치 순서 (어두운 → 밝은 → 투명). Sunny 포함 */
const SWATCHES: MediaBackground[] = ['studio_dark', 'studio_light', 'warm_paper', 'brick_red', 'sky', 'sunny', 'transparent'];
const BINDING_NAME: Record<QuickBinding, string> = { title: 'Work name', creator: 'Creator name', 'part-count': 'Parts count', dimensions: 'Size' };

/** Template 모드의 묶음. id는 localStorage의 기억 값이기도 하다. 템플릿 고유 묶음이 맨 위: build = 쇼케이스 (조립 장면이 있고 3D 모델이 있을 때만), tour = 모델 투어 (템플릿 통합 B) */
const GROUPS = ['photos', 'build', 'tour', 'loop', 'words', 'look', 'sound', 'format', 'details'] as const;
type GroupId = (typeof GROUPS)[number];
const OPEN_KEY = 'lefa-makeit-open';
/** 템플릿마다 따로 기억한다 — 다른 템플릿에서 펼친 것이 이 템플릿의 처음 펼침(DEFAULT_OPEN)을 가리지 않게 */
const openKey = (slug: string | null) => `${OPEN_KEY}:${slug ?? 'blank'}`;

/** 펼친 묶음을 기억했다 돌려준다 (비공개 모드 등에서는 기억하지 않는다). 기억이 없으면 undefined, 일부러 모두 닫았으면 null */
function rememberedOpen(slug: string | null): GroupId | null | undefined {
  try { const v = localStorage.getItem(openKey(slug)); if (v === '') return null; return (GROUPS as readonly string[]).includes(v ?? '') ? (v as GroupId) : undefined; } catch { return undefined; }
}
function rememberOpen(slug: string | null, id: GroupId | null) {
  try { localStorage.setItem(openKey(slug), id ?? ''); } catch { /* 기억만 안 하는 것 — 동작은 그대로 */ }
}
/** 처음 열 때 펼쳐 두는 묶음: 설명서 홍보 템플릿은 엔딩 문구(Closing line)를 바로 쓰게 Words, 쇼케이스는 "Build the model first"가 보이게 Build (기억한 것이 먼저) */
const DEFAULT_OPEN: Partial<Record<string, GroupId>> = { 'cinematic-reveal': 'build', 'hero-reveal': 'tour', 'infinite-loop': 'loop', 'build-timelapse': 'photos', 'before-after': 'photos', 'detail-reveal': 'photos', 'final-brick': 'photos', 'technique-tutorial': 'photos', 'photo-carousel': 'photos' };
/** 쇼케이스 Build 묶음을 보일지 (모델이 있고 조립 장면 자리가 있을 때 — 옛 Satisfying Build 프로젝트도) */
/** 이미지 모드의 묶음: 시간이 없어서 Build · Tour · Sound · 템플릿 묶음이 없다 */
const IMAGE_GROUPS: readonly GroupId[] = ['words', 'look', 'format', 'details'];
export const hasBuildGroup = (sh: Shell) => !!sh.p.model && canSetBuildFirst(sh.s);

/** 오른쪽 360 (데스크톱) — ED01 */
export function MakeItYours({ sh }: { sh: Shell }) {
  if (makeV3(sh)) return <MakeItYoursV3 sh={sh} />; // 템플릿 개편 S2: 플래그가 켜진 영상 3D 프로젝트만 새 5묶음 (이미지 · 사진 프로젝트와 플래그 꺼짐은 아래 지금 것)
  return <MakeItYoursOld sh={sh} />;
}
function MakeItYoursOld({ sh }: { sh: Shell }) {
  const { t, setMode } = sh;
  const [open, setOpen] = useState<GroupId | null>(() => sh.image ? 'words' : rememberedOpen(sh.s.templateSlug) ?? DEFAULT_OPEN[resolveTemplateSlug(sh.s.templateSlug) ?? ''] ?? null);
  // 사진 템플릿(실물 창작자 P1): 맨 위 Timelapse / Before & After 묶음, 3D 카메라가 없어 Details는 뺀다
  const photo = isPhotoProject(sh.s);
  const image = sh.image;
  const groups = GROUPS.filter((id) => image ? IMAGE_GROUPS.includes(id) : (id !== 'photos' || photo) && (id !== 'details' || !photo) && (id !== 'sound' || resolveTemplateSlug(sh.s.templateSlug) !== 'photo-carousel') && (id !== 'build' || hasBuildGroup(sh)) && (id !== 'tour' || hasTourGroup(sh)) && (id !== 'loop' || hasLoopGroup(sh)));
  const toggle = (id: GroupId) => { const next = open === id ? null : id; rememberOpen(sh.s.templateSlug, next); setOpen(next); };
  // 미리보기에서 끝 글의 "고치기" (템플릿 통합 C · TPL04): Words를 펼친다 — Closing line 칸이 포커스한다
  useEffect(() => { if (sh.closingAsk && open !== 'words') setOpen('words'); }, [sh.closingAsk]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <aside className="lf-ed5-col lf-ed5-col--right lf-mi" aria-label={t('Make it yours')} data-testid="make-it-yours">
      <div className="lf-mi-head">
        <h2>{image ? t('Make your image') : t('Make it yours')}</h2>
        <p className="lf-caption">{t('Changes show in the preview right away.')}</p>
      </div>
      {image ? <PhotoSourceCard sh={sh} /> : photo ? <PhotoSourceRow /> : <ModelCard />}
      {!image && <MovedNote />}
      {!image && !photo && <FrontRow />}
      {groups.map((id) => <Group key={id} sh={sh} id={id} open={open === id} onToggle={() => toggle(id)} />)}
      {!image && <div className="lf-ed5-fine">
        <Button variant="secondary" size="lg" fullWidth onClick={() => setMode('fine')} data-testid="to-fine-tune">{t('Fine-tune')}</Button>
        <span className="lf-caption">{t('Timeline, camera keyframes, the model and each text clip.')}</span>
      </div>}
    </aside>
  );
}

/** 모델 카드 (ED01): 모델 · 버전 · "Change" = 개요의 "Use another version" (샘플 · 올린 파일 모델은 그 화면이 없어서 뺀다) */
export function ModelCard() {
  const { t, p } = useShellContext();
  if (!p.model) return null;
  const m = p.model;
  return (
    <div className="lf-mi-card">
      <span className="lf-mi-card__icon" aria-hidden><BoxIcon size={18} /></span>
      <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
        <b className="lf-clamp1">{m.title}</b>
        <span className="lf-caption">{[m.version ? t('3D model v{n}', { n: m.version }) : t('3D model'), t('read-only copy')].join(' · ')}</span>
      </span>
      {versionSwitchable(p) && <Link className="lf-mi-card__change" href={`/studio/media/projects/${p.id}/model`} data-testid="mi-change-model">{t('Change')}</Link>}
    </div>
  );
}

/** 사진 템플릿의 맨 위 묶음 내용 (템플릿마다 다르다) */
function PhotoGroupBody({ sh, onPhotos }: { sh: Shell; onPhotos?: () => void }) {
  const slug = resolveTemplateSlug(sh.s.templateSlug);
  return slug === 'technique-tutorial' || slug === 'photo-carousel' ? <StepsBody /> : slug === 'before-after' ? <BeforeAfterBody /> : slug === 'detail-reveal' ? <FocusBody /> : slug === 'final-brick' ? <FinalBrickBody /> : <TimelapseBody {...(onPhotos ? { onPhotos } : {})} />;
}

/** 접히는 묶음 하나. 닫혀 있으면 머리글(누르는 단추)에 지금 값 한 줄, 펼치면 내용 */
function Group({ sh, id, open, onToggle }: { sh: Shell; id: GroupId; open: boolean; onToggle: () => void }) {
  const { t, image } = sh;
  const title = { photos: t(photoGroupName(sh.s)), build: t('Build'), tour: t('Tour'), loop: t('Loop'), words: t('Words'), look: image ? t('Retouch') : t('Look'), sound: t('Sound'), format: t('Format'), details: t('Details') }[id];
  const ICON = { photos: photoGroupIcon(sh.s, 20), build: <Hammer size={20} />, tour: <Route size={20} />, loop: <Repeat size={20} />, words: <Type size={20} />, look: image ? <WandSparkles size={20} /> : <Palette size={20} />, sound: <Music size={20} />, format: <RectangleHorizontal size={20} />, details: <Crosshair size={20} /> }[id];
  const summary = groupSummary[id](sh);
  const bodyId = `mi-${id}-body`;
  return (
    <section className="lf-mi-group" data-testid={`mi-${id}`} data-open={open || undefined}>
      <button type="button" className="lf-mi-group__head" aria-expanded={open} aria-controls={open ? bodyId : undefined} data-testid={`mi-${id}-toggle`} onClick={onToggle}>
        <span className="lf-mi-group__icon" aria-hidden>{ICON}</span>
        <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
          <span className="lf-mi-group__t">{title}</span>
          {summary && <span className="lf-mi-group__sum" title={summary}><span className="lf-clamp1">{summary}</span></span>}
        </span>
        <span className="lf-mi-group__chev" aria-hidden><ChevronDown size={20} /></span>
      </button>
      {open && <div id={bodyId} className="lf-mi-group__body">{groupBody[id](sh, bodyId)}</div>}
    </section>
  );
}

type MiBody = (sh: Shell, id: string) => ReactNode;

const groupSummary: Record<GroupId, (sh: Shell) => string | null> = {
  /** Timelapse: "Medium · 18 photos · day labels" · Before & After: "Nov 3 → Dec 4" */
  photos: (sh) => photoSummary(sh),
  /** TPL01: "Build first · 20 s" · 끈 것은 "Quick cuts · 20 s" */
  build: ({ t, s }) => `${buildFirstOf(s) ? t('Build first') : t('Quick cuts')} · ${t('{n} s', { n: lengthSeconds(s) })}`,
  /** TPL03: "Walk · 2 close-ups" */
  tour: (sh) => tourSummary(sh),
  /** S4: "Orbit · 6 s" */
  loop: (sh) => loopSummary(sh),
  /** ED01: "Gingerbread House · Lefa Samples · 1,461 parts" — 켜 둔 정보의 값만 */
  words: ({ t, s, p, bounds }) => {
    const shown = shownBindings(s);
    const fmt = textFormatter(t);
    const parts = p.model?.parts ?? s.work.partCount;
    const measured = bounds ? modelSize(bounds, sizeUnitOf(s.work)) : null;
    const size = hasManualSize(s.work.dimensions) ? s.work.dimensions : measured;
    const one = (b: QuickBinding) => {
      if (!shown[b]) return null;
      if (b === 'title') return s.work.title;
      if (b === 'creator') return s.work.creator;
      if (b === 'part-count') return parts ? t('{n} parts', { n: t.num(parts) }) : null;
      return size ? fmt({ binding: 'dimensions', ...size }) : null;
    };
    return QUICK_BINDINGS.map(one).filter((x): x is string => !!x).join(' · ') || t('None');
  },
  look: ({ t, s, image }) => {
    if (image) return retouchSummary(t, s.retouch); // 이미지 모드: Look 자리가 Retouch (Style 칩 없음)
    const scope = backgroundScope(s);
    const bg = scope.project ?? scope.base ?? 'studio_dark';
    return `${t(findStyle(styleOf(s))?.name ?? 'None')} · ${t(BG_NAME[bg])}`;
  },
  sound: ({ t, s, files }) => { const m = musicOf(s); return m ? files[m]?.name || t('Music') : t('No music'); },
  format: ({ t, s, image }) => {
    if (image) return imageSizeLine(t, s.aspect);
    if (s.templateSlug === 'technique-tutorial') return t('{ratio} · {s} s from your steps', { ratio: s.aspect, s: Math.round((s.durationFrames / s.fps) * 10) / 10 });
    if (s.templateSlug === 'photo-carousel') return t('{ratio} · {n} slides, one image each', { ratio: s.aspect, n: carouselSlides(s).slides.length });
    if (s.templateSlug === 'build-timelapse') return `${s.aspect} · ${t('Length follows your photos')}`;
    if (s.templateSlug === 'detail-reveal' || s.templateSlug === 'final-brick') return `${s.aspect} · ${t('Length follows your choices')}`;
    const n = lengthSeconds(s);
    const tpl = findTemplate(s.templateSlug ?? '');
    const len = tpl && tpl.durationS === n ? t('{n} s (template length)', { n }) : t('{n} s', { n });
    return `${s.aspect} · ${len}`;
  },
  // 디테일 칸은 모델 투어의 Tour 묶음으로 옮겼다 (템플릿 통합 B)
  details: ({ t, s, image }) => image ? [t(BG_NAME[backgroundOf(s)]), hasModelScene(s) ? t('front side set') : t('Photo and logo')].join(' · ') : (s.scenes.some((sc) => sc.kind === 'model') ? t('Camera path and photos') : t('Photos, a logo or other details.')),
};

const groupBody: Record<GroupId, MiBody> = {
  photos: (sh) => <PhotoGroupBody sh={sh} />,
  build: (sh) => <BuildBody sh={sh} />,
  tour: () => <TourBody />,
  loop: () => <LoopBody />,
  words: (sh, id) => <WordsBody sh={sh} id={id} />,
  look: (sh, id) => sh.image ? <RetouchBody sh={sh} /> : <LookBody sh={sh} id={id} />,
  sound: (sh, id) => <SoundBody sh={sh} id={id} />,
  format: (sh) => <FormatBody sh={sh} />,
  details: (sh) => <DetailsBody sh={sh} />,
};

/* ── Words (ED03 · EDM02): 작품 이름 · 만든 이 (스위치 + 칸) · 부품 수 · 크기 · 직접 쓴 문구는 Fine-tune에서 */

export function WordsBody({ sh }: { sh: Shell; id: string }) {
  const { t, s, p, edit, setMode, setTab, bounds } = sh;
  const shown = shownBindings(s);
  const has = { title: !!s.work.title, creator: !!s.work.creator, 'part-count': !!s.work.partCount, dimensions: sizeSource(s, bounds) !== 'none' } satisfies Record<QuickBinding, boolean>;
  // 고친 글자가 미리보기에 보이게 (재생 헤드가 그 글자 구간 밖이면 보이는 프레임으로)
  const is = (b: QuickBinding) => (c: Clip) => c.text?.binding === b;
  const onSwitch = (b: QuickBinding) => (e: ChangeEvent<HTMLInputElement>) => { const on = e.currentTarget.checked; edit((x) => setShown(x, b, on, bounds), undefined, on ? is(b) : undefined); };
  return (
    <div className="lf-mi-words">
      {(['title', 'creator'] as const).map((b) => (
        <div key={b} className="lf-mi-words__field">
          <Switch label={t(BINDING_NAME[b])} checked={shown[b]} onChange={onSwitch(b)} />
          {shown[b] && <Input aria-label={t(BINDING_NAME[b])} value={(b === 'title' ? s.work.title : s.work.creator) ?? ''} maxLength={120} size="md"
            onChange={(e) => { const v = e.currentTarget.value; edit((x) => setWork(x, b === 'title' ? { title: v } : { creator: v }), b === 'title' ? 'work-title' : 'work-creator', is(b)); }} />}
          {shown[b] && !has[b] && <span className="lf-caption">{t('Empty. Type it in above to show it.')}</span>}
        </div>
      ))}
      {(!sh.image || hasModelScene(s)) && <><div className="lf-mi-row">
        <Switch label={t('Parts count')} checked={shown['part-count']} onChange={onSwitch('part-count')} />
        {(p.model?.parts ?? s.work.partCount) ? <span className="lf-caption">{t('{n} parts', { n: t.num(p.model?.parts ?? s.work.partCount!) })}</span> : null}
      </div>
      <div className="lf-mi-words__field">
        <div className="lf-mi-row"><Switch label={t('Size')} checked={shown.dimensions} onChange={onSwitch('dimensions')} /></div>
        {shown.dimensions && <SizeInput s={s} bounds={bounds} edit={(op, key) => edit(op, key, is('dimensions'))} />}
      </div>
      </>}
      {!sh.image && <>
      {isPhotoProject(s) && <CreditLine />}
      <ClosingLine sh={sh} /></>}
      <p className="lf-caption lf-mi-note" data-testid="mi-words-note"><Info size={16} aria-hidden />{sh.image ? t('These words change this image only. Click a line in the preview to edit, move or delete it.') : t('These words change this video only. Click a line in the preview to edit, move or delete it.')}</p>
      {!sh.image && <div>
        <Button size="sm" variant="ghost" leadingIcon={<Type size={14} />} onClick={() => { setMode('fine'); setTab('text'); }} data-testid="mi-add-words">{t('Add your own words in Fine-tune')}</Button>
      </div>}
    </div>
  );
}

/* ── Look (ED02 · EDM03): 스타일(제안 · 설명) · 배경 스와치 + 범위 · 브랜드 프리셋 */

function LookBody({ sh }: { sh: Shell; id: string }) {
  const { t, s, style, suggested, ed } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const styleId = `${uid}-style`;
  return (
    <div className="lf-mi-look">
      <span className="lf-mi-rowhead" id={styleId}>
        <span className="lf-mi-label">{t.ctx('Style', 'video')}</span>
        <span className="lf-mi-scope" aria-hidden><Layers size={14} />{t('All scenes')}</span>
      </span>
      <StylePicker snapshot={s} suggested={suggested} onPick={style.pick} labelledBy={styleId} />
      <BackgroundPicker sh={sh} />
      <BrandApply snapshot={s} run={(f) => {
        // 브랜드의 끝맺는 말이 엔딩 문구 줄을 채우면 미리보기가 엔딩으로 가서 보여 준다
        const r = ed.apply(f);
        if (r.ok && endingLineOf(r.snapshot) !== endingLineOf(s)) sh.reveal(r.snapshot, (_c, tr) => tr.id === CTA_TRACK);
        return r;
      }} />
    </div>
  );
}

/** 배경 스와치 7개 (+ 범위 · 이름 한 줄). 영상은 Look 묶음, 이미지는 Details의 "Background · lighting" 소제목 아래 (모든 이미지 프로젝트 — 투명 PNG 사진도 배경을 고른다) */
export function BackgroundPicker({ sh }: { sh: Shell }) {
  const { t, s, edit, image } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const bgId = `${uid}-bg`;
  const scope = backgroundScope(s);
  const scopeLine = scope.project ? t('All scenes') : t('{n} scenes differ', { n: scope.overrides.length });
  const now = scope.project ?? scope.base ?? 'studio_dark';
  return <>
    {image ? null : (
      <span className="lf-mi-rowhead" id={bgId}>
        <span className="lf-mi-label">{t('Background')}</span>
        <span className="lf-mi-scope" aria-hidden><Layers size={14} />{t('All scenes')}</span>
      </span>
    )}
    <div className="lf-mi-swatches" role="radiogroup" aria-label={t('Background')} aria-labelledby={image ? undefined : bgId} data-testid="mi-backgrounds">
      {SWATCHES.map((b) => (
        <button key={b} type="button" role="radio" aria-checked={now === b} aria-label={t(BG_NAME[b])} title={t(BG_NAME[b])}
          className="lf-mi-swatch" style={{ background: BACKGROUNDS[b].swatch }} data-bg={b}
          onClick={() => edit((x) => setBackground(x, b))} />
      ))}
    </div>
    <span className="lf-caption" data-testid="mi-bg-scope">{image ? t(BG_NAME[now]) : <>{t(BG_NAME[now])} · {scopeLine}</>}</span>
    <BackgroundPhotoRows sh={sh} />
  </>;
}

/** 이미지의 조명 (3D 모델 소스일 때만): 프리셋 · 밝기 · 빛 방향 · 되돌리기 — 영상 Scene 패널과 같은 LightingRows, 같은 environment.lighting (F-L1) */
function ImageLighting({ sh }: { sh: Shell }) {
  const { s, edit } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const scene = s.scenes.find((x) => x.kind === 'model');
  if (!scene) return null;
  return (
    <LightingRows id={`${uid}-light`} scene={scene} layout="stacked" update={(patch, key) => edit((x) => updateScene(x, scene.id, patch), key)} />
  );
}

/* ── Sound (ED05의 Sound 블록): No music / My file / Music files + 권리 안내 + 현재 음악(이름 · 빼기 · 음량) */

export function SoundBody({ sh }: { sh: Shell; id: string }) {
  const { t, s, p, files, edit, panelDispatch } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const [pane, setPane] = useState<'mine' | 'files' | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { busy, upload } = useAssetUpload(p.id, { only: 'audio', onAdded: (added) => { const a = added[0]; if (a) edit((x) => setMusic(x, a.id)); } });
  const musicId = musicOf(s);
  const list = Object.entries(files).filter(([, f]) => f.kind === 'audio');
  const seg = musicId ? (pane ?? 'files') : (pane ?? 'none');
  const track = s.tracks.find((x) => x.type === 'audio' && x.clips.length > 0);
  const clip = track?.clips[0];
  const full = list.length >= AUDIO_PER_PROJECT;
  return (
    <div className="lf-mi-sound">
      <SegmentedControl<'none' | 'mine' | 'files'> aria-label={t('Sound')} size="md" fullWidth value={seg}
        options={[{ value: 'none', label: t('No music') }, { value: 'mine', label: t('My file') }, { value: 'files', label: t('Music files') }]}
        onValueChange={(v) => { if (v === 'none') { if (musicId) edit((x) => setMusic(x, null)); setPane(null); } else setPane(v === 'mine' ? 'mine' : 'files'); }} />
      {musicId && clip && track && (
        <>
          <div className="lf-mi-now" data-testid="mi-music-now">
            <Music size={16} aria-hidden />
            <span className="lf-clamp1" style={{ minWidth: 0 }}>{files[musicId]?.name || t('Music')}</span>
            <Button size="sm" variant="ghost" onClick={() => { edit((x) => setMusic(x, null)); setPane(null); }} data-testid="mi-music-remove">{t('Take this music out')}</Button>
          </div>
          <div className="lf-mi-row">
            <label htmlFor={`${uid}-vol`}>{t('Volume')}</label>
            <NumberField id={`${uid}-vol`} value={Math.round(clip.audioGain * 100)} min={0} max={AUDIO_EDIT_CONFIG.maxVolumePct} step={5} unit="%" testId="mi-volume"
              onCommit={(n) => { panelDispatch({ type: 'update-clip', clipId: clip.id, patch: { audioGain: n / 100 }, coalesceKey: `mi-volume:${clip.id}` }); }} />
          </div>
        </>
      )}
      {pane === 'mine' && (
        <div className="lf-stack" style={{ gap: 6 }}>
          <Button size="md" variant="secondary" leadingIcon={<Music size={14} />} loading={busy} disabled={full} onClick={() => picker.current?.click()} data-testid="mi-music-upload">{t('Add a music file')}</Button>
          <input ref={picker} type="file" accept={AUDIO_ACCEPT} multiple hidden data-testid="mi-music-file"
            onChange={(e) => { const l = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void upload(l.slice(0, AUDIO_PER_PROJECT - list.length)); }} />
          <p className="lf-caption">{full ? t(AUDIO_FULL, { n: AUDIO_PER_PROJECT }) : t(AUDIO_NOTE, { mb: AUDIO_MAX_MB, n: AUDIO_PER_PROJECT })}</p>
        </div>
      )}
      {pane === 'files' && (list.length
        ? (
          <ul className="lf-mi-list" aria-label={t('Music files')} data-testid="mi-music-list">
            {list.map(([aid, f]) => (
              <li key={aid}>
                <button type="button" className="lf-mi-list__item" aria-pressed={aid === musicId} data-testid="mi-music-item"
                  onClick={() => { if (aid !== musicId) edit((x) => setMusic(x, aid)); }}>
                  <Music size={16} aria-hidden /><span className="lf-clamp1" style={{ minWidth: 0 }}>{f.name || t('Music')}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="lf-caption">{t('No music in this project yet.')}</p>)}
      <p className="lf-caption">{t('Only use music you own or have permission to use. You confirm this when you export.')}{' '}
        <Link href="/terms">{t('Read the rules')}</Link></p>
    </div>
  );
}

/* ── Build (템플릿 통합 TPL02 · TPL02b): "Build the model first" · 영상 길이(+ 장면 나눔 한 줄) · 서브모델이 날아오는 방향 */

/** 장면 나눔 한 줄: "Opening 3 s · Build 10 s · Reveal 7 s" — 조립 자리(몽타주 컷 포함)는 한 칸, 끄면 "Quick cuts" */
export function sceneSplit(t: Shell['t'], s: ProjectSnapshot): string {
  const region = assemblyRegion(s); const ids = new Set(region?.scenes.map((sc) => sc.id));
  const out: string[] = []; let regionAt = -1; let regionFrames = 0;
  for (const sc of sortedScenes(s.scenes)) {
    if (ids.has(sc.id)) { if (regionAt < 0) { regionAt = out.length; out.push(''); } regionFrames += sc.durationFrames; continue; }
    out.push(`${sceneName(t, sc)} ${t('{n} s', { n: Math.round(sc.durationFrames / s.fps) })}`);
  }
  if (regionAt >= 0) out[regionAt] = `${buildFirstOf(s) ? t('Build') : t('Quick cuts')} ${t('{n} s', { n: Math.round(regionFrames / s.fps) })}`;
  return out.join(' · ');
}

export function BuildBody({ sh }: { sh: Shell }) {
  const { t, s } = sh;
  return (
    <div className="lf-tm-build" data-testid="mi-build-body">
      <BuildFirst />
      <span className="lf-mi-label">{t('Video length')}</span>
      <LengthPicker />
      <p className="lf-tm-build__split" data-testid="mi-build-split">{sceneSplit(t, s)}</p>
      <BuildSection bare />
    </div>
  );
}

/* ── Format (ED01): 길이 칩만 — 비율은 미리보기 아래 한 곳 (결정 2) */

export function FormatBody({ sh }: { sh: Shell; id?: string }) {
  const { t, s } = sh;
  // 이미지: 길이가 없다 — 크기 한 줄 (비율은 미리보기 아래 한 곳 — 폰은 위 AspectPicker)
  if (sh.image) return <div className="lf-mi-format"><span className="lf-mi-label">{t('Size')}</span><p className="lf-caption" data-testid="mi-image-size">{imageSizeLine(t, s.aspect)}</p></div>;
  // Build Timelapse: 길이는 사진 수 × Speed가 정한다 (칩을 숨기고 한 줄만 — 길이를 직접 정하려면 Fine-tune › Project)
  if (s.templateSlug === 'build-timelapse') return <div className="lf-mi-format"><span className="lf-mi-label">{t('Length')}</span><p className="lf-caption" data-testid="mi-length-follows">{t('Length follows your photos')}</p></div>;
  // Technique Tutorial · Photo carousel (P3): 길이는 단계 수 × 시간 (캐러셀은 영상 길이 없이 슬라이드 수)
  if (s.templateSlug === 'technique-tutorial') return <div className="lf-mi-format"><span className="lf-mi-label">{t('Length')}</span><p className="lf-caption" data-testid="mi-length-follows">{t('Length follows your steps')}</p></div>;
  if (s.templateSlug === 'photo-carousel') return <div className="lf-mi-format"><span className="lf-mi-label">{t('Slides')}</span><p className="lf-caption" data-testid="mi-length-follows">{t('{n} slides, one image each', { n: carouselSlides(s).slides.length })}</p></div>;
  // Detail Reveal · Final Brick (P2): 길이는 점 수 · Hold time · 영상 클립이 정한다
  if (s.templateSlug === 'detail-reveal' || s.templateSlug === 'final-brick') return <div className="lf-mi-format"><span className="lf-mi-label">{t('Length')}</span><p className="lf-caption" data-testid="mi-length-follows">{t('Length follows your choices')}</p></div>;
  return (
    <div className="lf-mi-format">
      <span className="lf-mi-label">{t('Length')}</span>
      <LengthPicker />
    </div>
  );
}

/* ── Details (ED04 · D10 CAM01): 카메라 · 정면(여기만 — 결정 3) · 조립 보여 주기(단계 없는 모델) · 사진·영상 · 로고. 디테일 칸은 모델 투어의 Tour 묶음 (템플릿 통합 B) */

/** 영상 3D의 정면은 여기 없다 — Make it yours 맨 위 줄 (template-parts FrontRow) · 폰 옛 화면은 Template 탭의 "Front of the model" 줄. 이미지 모드는 그대로 */
export function DetailsBody({ sh }: { sh: Shell; id?: string }) {
  const { t, p } = sh;
  const logo = p.assets.find((a) => a.role === 'logo' && a.kind === 'image' && a.status === 'ready') ?? null;
  if (sh.image) return (
    <div className="lf-mi-details">
      <h3 className="lf-mi-label lf-mi-sub">{t('Background · lighting')}</h3>
      <BackgroundPicker sh={sh} />
      <ImageLighting sh={sh} />
      {hasModelScene(sh.s) ? <Front compact /> : <ImagePhoto />}
      <ImageView sh={sh} />
      <h3 className="lf-mi-label lf-mi-sub">{t('Logo · saved kit')}</h3>
      <LogoBit logo={logo} />
      <BrandApply snapshot={sh.s} run={(f) => sh.ed.apply(f)} />
      {!logo && <p className="lf-caption">{t('A logo is optional. Add one and it sits over the image.')}</p>}
    </div>
  );
  return (
    <div className="lf-mi-details">
      <CameraPathPart />
      {/* 쇼케이스는 맨 위 Build 묶음에 있다 (폰은 Make it yours 묶음이 없어 여기 그대로) */}
      {(sh.phone || !hasBuildGroup(sh)) && <BuildSection />}
      <QuickMedia projectId={p.id} files={sh.files} q={sh.ed} />
      <LogoBit logo={logo} />
      {!logo && <p className="lf-caption">{t('A logo is optional. Add one and it sits over the video.')}</p>}
    </div>
  );
}

/** 로고 올리기 (Elements와 같은 액션): 올리면 영상 위 오른쪽 위로 얹는다. 이미 있으면 "Add your logo" */
export function LogoBit({ logo }: { logo: { id: string } | null }) {
  const { t, s, p, panelDispatch, ed } = useShellContext();
  const add = (assetId: string) => {
    const r = addElement(s, { assetId, name: 'Logo', position: 'top-right' });
    if (r.ok) { panelDispatch({ type: 'replace', snapshot: r.snapshot }); if (r.clipId && r.trackId) ed.select({ kind: 'clip', id: r.clipId, trackId: r.trackId }); }
  };
  if (logo) return <Button size="sm" variant="secondary" leadingIcon={<Stamp size={14} />} onClick={() => add(logo.id)} data-testid="mi-add-logo">{t('Add your logo')}</Button>;
  return <AssetUploadButton projectId={p.id} label={t('Upload a logo')} logo icon={<Stamp size={14} />} testId="mi-upload-logo"
    onAdded={(added) => { const a = added[0]; if (a) add(a.id); }} />;
}

/* ── 폰 (EDM02 Words · EDM03 Look): 아래 탭이 여는 바닥 시트 — 같은 묶음을 그대로 (Details는 Format 안) */

/** 폰 탭의 시트. Template 탭의 시트는 갤러리 쪽(TemplatePhone) — 여기는 Words · Look · Sound · Format(+Details)만 */
const MI_SHEETS: Record<string, { title: string; body: MiBody }> = {
  text: { title: 'Words', body: (sh, id) => <WordsBody sh={sh} id={id} /> },
  style: { title: 'Look', body: (sh, id) => sh.image ? <RetouchBody sh={sh} /> : <LookBody sh={sh} id={id} /> },
  music: { title: 'Sound', body: (sh, id) => <SoundBody sh={sh} id={id} /> },
  format: { title: 'Format', body: (sh) => sh.image ? <ImageFormatBody sh={sh} /> : <><AspectPicker /><FormatBody sh={sh} />{!isPhotoProject(sh.s) && <div className="lf-mi-sheet__details"><DetailsBody sh={sh} /></div>}</> },
};
/** 이미지 편집기의 폰 Format 시트: 비율(2×2) · 크기 한 줄 · 배경 · 사진 · 로고 (구역 사이 20px) */
function ImageFormatBody({ sh }: { sh: Shell }) {
  const { t, s } = sh;
  const { width, height } = outputSize('image', s.aspect);
  return (
    <div className="lf-mimg-format">
      <PhotoSourceCard sh={sh} />
      <div className="lf-mimg-format__ratio">
        <span className="lf-mi-label">{t.ctx('Ratio', 'photo')}</span>
        <AspectPicker />
        <p className="lf-caption" data-testid="mi-image-size">{t('Size {w} × {h} px', { w: width, h: height })}</p>
      </div>
      {!isPhotoProject(s) && <DetailsBody sh={sh} />}
    </div>
  );
}
export function MakeItSheet({ sheet, setSheet, onTour }: { sheet: string | null; setSheet: (s: string | null) => void; onTour?: () => void }) {
  const sh = useShellContext(); const { t } = sh;
  if (makeV3(sh)) return <MakeItSheetV3 sheet={sheet} setSheet={setSheet} {...(onTour ? { onTour } : {})} />;
  // 사진 템플릿의 폰 시트 (실물 창작자 P1): 맨 위 묶음(Timelapse · Before & After) 시트와 그 안의 Photos 시트
  if (sheet === 'photos' || sheet === 'photolist') {
    const list = sheet === 'photolist';
    const n = (timelapseOf(sh.s)?.photos.length ?? 0);
    return (
      <Dialog open onOpenChange={(o) => { if (!o) setSheet(list ? 'photos' : null); }} title={list ? t('Photos ({n})', { n }) : t(photoGroupName(sh.s))} closeLabel={t('Close')} className="lf-mq-sheet lf-mi-sheet"
        footer={<Button variant="primary" fullWidth onClick={() => setSheet(list ? 'photos' : null)}>{t('Done')}</Button>}>
        {list ? <PhotosSheetBody /> : <><PhotoSourceRow /><PhotoGroupBody sh={sh} onPhotos={() => setSheet('photolist')} /></>}
      </Dialog>
    );
  }
  const mi = sheet ? MI_SHEETS[sheet] : null;
  if (!mi) return null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) setSheet(null); }} title={t(sh.image && sheet === 'style' ? 'Retouch' : mi.title)} closeLabel={t('Close')} className="lf-mq-sheet lf-mi-sheet"
      footer={<Button variant="primary" fullWidth onClick={() => setSheet(null)}>{t('Done')}</Button>}>
      {mi.body(sh, 'mi-sheet')}
      {/* 새 화면의 More 시트가 없는 폰(옛 화면 · 사진 프로젝트)은 둘러보기를 Format 시트에서 다시 본다 */}
      {sheet === 'format' && onTour && <Button variant="secondary" fullWidth leadingIcon={<CircleHelp size={16} />} onClick={onTour} aria-haspopup="dialog" data-testid="tour-replay">{t('Replay the tour')}</Button>}
    </Dialog>
  );
}
