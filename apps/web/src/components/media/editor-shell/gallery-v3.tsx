// Media Lab 편집기 — 새 템플릿 갤러리 (템플릿 개편 S2 · MEDIA_TEMPLATES_V3 · Figma D28 F1 · F1b · F1c · F2 · F2b · 폰 F1m · F2m).
// 3D 템플릿 / 사진 템플릿 구역 + 목적 칩, 카드(시간 · 태그 · Recommended · 추천 Mood · Feel), 카드 한 장만 움직이는 미리보기, 카드 자세히.
// 움직이는 미리보기: 호버 · 포커스된 카드 한 장, 없으면 고른 카드 한 장만. 10칸(TBD)을 8fps(TBD)로 번갈아 보인다 — 영상이 아니다 (thumbs renderTemplateClip).
// 터치 기기 · 움직임 줄이기에서는 정지 그림 + 재생 단추(한 번 재생). 숫자 · 태그 · 추천 칩은 media-tplv3-shell-config (TBD), 화면 문구는 media-tplv3-gallery 카탈로그
import { Box, Check, CircleCheck, Info, Lock, Play, Sparkles } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Button, Dialog } from '@/ui';
import { clipFailed, clipFrames, renderTemplateClip, subscribeThumbs, thumbUrlAlive, type TemplateThumbInput } from '@/lib/media/thumbs';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import { TPLV3_SHELL_CONFIG } from '@api/lib/media-tplv3-shell-config';
import { PURPOSE_NAME } from '@/components/media/Templates';
import { buildStepsOf, isPhotoTemplate, projectPhotoIds, resolveTemplateSlug, templateAvailability, templateMetaOf, type MediaTemplate, type MediaTemplateSlug } from '@api/lib/media-scene';
import type { AtmosphereSlug, FeelSlug } from '@api/lib/media-template-v3-config';
import { DESCS, galleryTemplates, templateMemo, thumbInputOf, useInView, useThumb } from './gallery';
import { ChoosePhotosDialog, PhotoCardShot } from './photo-parts';
import type { Shell } from './useShell';
import '@/styles/media-d5-gallery.css';
import '@/styles/media-tplv3-gallery.css';

const MOOD_NAME: Record<AtmosphereSlug, string> = { midnight: 'Midnight', pure: 'Pure', motorsport: 'Motorsport', 'golden-hour': 'Golden Hour', industrial: 'Industrial' };
const FEEL_NAME: Record<FeelSlug, string> = { calm: 'Smooth', balanced: 'Dynamic', bold: 'Aggressive' };
const PURPOSE_CHIPS = ['showcase', 'build', 'instructions', 'technical', 'loop'] as const;
type PurposeChip = (typeof PURPOSE_CHIPS)[number];
const CHIP_NAME: Record<PurposeChip, string> = { ...PURPOSE_NAME, loop: 'Loop' };
const purposeOf = (tpl: MediaTemplate): string => (templateMetaOf(tpl).loop ? 'loop' : tpl.purpose);

function useMedia(query: string): boolean {
  return useSyncExternalStore((cb) => { const m = window.matchMedia(query); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, () => window.matchMedia(query).matches, () => false);
}
/** 호버가 없는 기기(터치) 또는 움직임 줄이기: 저절로 움직이지 않는다 — 정지 그림 + 재생 단추 */
export function useStillOnly(): boolean {
  const reduced = useMedia('(prefers-reduced-motion: reduce)'); const noHover = useMedia('(hover: none)');
  return reduced || noHover;
}

/** 추천 칩의 글자들: ["Midnight", "Dynamic", "Rain"] (템플릿 메타 defaults에 있는 것만) */
function recommendedOf(tpl: MediaTemplate): { mood?: AtmosphereSlug; feel?: FeelSlug; variant?: { slug: string; name: string } } {
  const m = templateMetaOf(tpl); const d = m.defaults;
  const variant = d.variant ? m.variants.find((v) => v.slug === d.variant) : undefined;
  return { ...(d.atmosphere ? { mood: d.atmosphere } : {}), ...(d.feel ? { feel: d.feel } : {}), ...(variant ? { variant } : {}) };
}

/**
 * 한 카드의 움직이는 미리보기: run이면 10칸을 그리고(그린 칸부터 차례로) 다 그려지면 fps로 번갈아 보인다. loop=false면 한 번 돌고 onDone.
 * 돌려주는 것: 지금 보일 칸의 URL(없으면 null — 정지 그림) · 칸 번호 · 칸 수
 */
function useClip(input: TemplateThumbInput | null, run: boolean, o: { loop: boolean; onDone?: () => void }) {
  const n = TPLV3_SHELL_CONFIG.clip.frames; const fps = TPLV3_SHELL_CONFIG.clip.fps;
  const key = input ? `${input.model.revisionId}|${input.slug}|${input.aspect}|${JSON.stringify(input.work ?? {})}` : '';
  const ready = useSyncExternalStore(subscribeThumbs, () => (input && run ? clipFrames(input, n).filter(Boolean).length : 0), () => 0);
  const failed = useSyncExternalStore(subscribeThumbs, () => (input && run ? clipFailed(input, n) : false), () => false);
  const [idx, setIdx] = useState(0);
  const done = useRef(o.onDone); done.current = o.onDone;
  // 편집기를 닫았다 여는 사이(뷰어 세대가 바뀜)에 줄에 서 있던 칸은 실패로 끝난다 — 두 번까지 다시 그린다 (그린 칸은 캐시에서 바로)
  const [retry, setRetry] = useState(0);
  useEffect(() => { if (failed && run && retry < 2) { const id = setTimeout(() => setRetry((r) => r + 1), 300); return () => clearTimeout(id); } }, [failed, run, retry]);
  useEffect(() => {
    if (!input || !run) return;
    // 한 틱 미룬다: 개발 서버(StrictMode)의 첫 마운트가 곧바로 닫히며 뷰어를 놓는데, 그 사이 시작한 그리기가 모델을 한 번 더 불러오게 하지 않는다
    const id = setTimeout(() => { void renderTemplateClip(input, n).catch(() => { /* 실패는 상태(failed)로 본다 */ }); }, 0);
    return () => clearTimeout(id);
  }, [key, run, retry]); // eslint-disable-line react-hooks/exhaustive-deps -- input의 바뀜은 key에 담긴다
  useEffect(() => {
    if (!run) { setIdx(0); return; }
    if (ready < n) return;
    let i = 0; setIdx(0);
    const id = setInterval(() => {
      i++;
      if (i >= n) { if (o.loop) i = 0; else { clearInterval(id); done.current?.(); return; } }
      setIdx(i);
    }, 1000 / fps);
    return () => clearInterval(id);
  }, [run, ready >= n, key, o.loop]); // eslint-disable-line react-hooks/exhaustive-deps
  const frames = input && run ? clipFrames(input, n) : [];
  return { url: run && ready >= n ? frames[idx] ?? null : null, idx: run ? (ready >= n ? idx : 0) : -1, n, failed };
}

/** 프레임 바: n칸, 지금 칸까지 켠다 */
function FrameBar({ idx, n, slug }: { idx: number; n: number; slug: string }) {
  return <span className="lf-c6-bar" aria-hidden data-testid={`tpl-card-bar-${slug}`}>{Array.from({ length: n }, (_, i) => <i key={i} data-on={i <= idx || undefined} />)}</span>;
}

/** 목록 한 줄의 카드 */
function Card({ sh, tpl, hovered, onHover, onInfo, still, playing, onPlay, tabStop }: {
  tabStop: string; sh: Shell; tpl: MediaTemplate; hovered: string | null; onHover: (slug: string | null) => void; onInfo: (slug: string, el: HTMLElement) => void; still: boolean; playing: string | null; onPlay: (slug: string | null) => void;
}) {
  const { t, s, p, pick, pendingTemplate } = sh;
  const slug = tpl.slug;
  const photo = isPhotoTemplate(slug);
  const current = resolveTemplateSlug(s.templateSlug) === slug;
  const converting = p.model?.state === 'converting';
  const photos = projectPhotoIds(s).length;
  const st = p.model?.state; const state: 'converting' | 'ready' | 'failed' | null = st === 'ready' || st === 'converting' || st === 'failed' ? st : null;
  const av = templateAvailability(slug, { hasSteps: buildStepsOf(p.model), modelState: state, hasModel: !!p.model, stepCount: p.model?.stepCountEarly ?? null, photos });
  const locked = !av.ok;
  const why = `lf-c5-why-${slug}`;
  const waiting = pendingTemplate === slug;
  const input = photo ? null : thumbInputOf(sh, slug);
  const moving = !still && !photo && !locked && !!input && (hovered ? hovered === slug : current); // 호버 · 포커스된 카드, 없으면 고른 카드 한 장만
  const once = still && playing === slug;
  const clip = useClip(input, moving || once, { loop: !once, onDone: () => onPlay(null) });
  const [ref, seen] = useInView<HTMLSpanElement>();
  const keep = useRef<string | null>(null);
  const thumb = useThumb(input ?? { slug, model: { revisionId: 'none' }, aspect: s.aspect }, !!input && seen && !photo);
  if (thumb?.state === 'ready') keep.current = thumb.url;
  const stillUrl = thumb?.state === 'ready' ? thumb.url : thumbUrlAlive(keep.current) ? keep.current : null;
  const url = clip.url ?? stillUrl;
  const failed = !photo && !!input && (thumb?.state === 'failed' || clip.failed) && !url;
  const m = templateMetaOf(tpl); const rec = recommendedOf(tpl);
  const recLine = [rec.mood ? t(MOOD_NAME[rec.mood]) : null, rec.feel ? t(FEEL_NAME[rec.feel]) : null, rec.variant ? t(rec.variant.name) : null].filter(Boolean).join(' · ');
  const tag = TPLV3_SHELL_CONFIG.cardTag[slug] ?? PURPOSE_NAME[tpl.purpose];
  const infoId = `lf-c6-info-${slug}`;
  return (
    <div className="lf-c6-item" data-item={slug} data-moving={moving || once || undefined}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') onHover(slug); }} onPointerLeave={() => onHover(null)}
      onFocusCapture={() => onHover(slug)} onBlurCapture={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHover(null); }}>
      <button type="button" role="radio" aria-checked={current} aria-disabled={locked || undefined} aria-describedby={locked ? why : undefined}
        tabIndex={tabStop === slug ? 0 : -1} className="lf-c5-card lf-c6-card" data-slug={slug} data-locked={locked || undefined} data-pending={waiting || undefined} aria-busy={waiting || undefined} data-testid={`tpl-card-${slug}`}
        onClick={() => { if (!locked) pick(slug); }}>
        {photo
          ? <span className="lf-c5-card__shot lf-c6-shot" data-state="ready"><PhotoCardShot slug={slug as Parameters<typeof PhotoCardShot>[0]['slug']} /><Lock className="lf-c5-card__lock" size={14} aria-hidden data-testid="tpl-lock" /></span>
          : (
            <span ref={ref} className="lf-c5-card__shot lf-c6-shot" data-state={input ? (failed ? 'failed' : url ? 'ready' : thumb?.state ?? 'idle') : 'empty'}>
              {url && <img src={url} alt="" loading="lazy" />}
              {!url && <span className="lf-c5-card__ghost" aria-hidden>{failed ? <Box size={20} /> : null}</span>}
              {(moving || once) && <FrameBar idx={clip.idx} n={clip.n} slug={slug} />}
              <Lock className="lf-c5-card__lock" size={14} aria-hidden data-testid="tpl-lock" />
            </span>
          )}
        <span className="lf-c5-card__body lf-c6-body">
          <b className="lf-c5-card__name">{t(tpl.name)}</b>
          {locked
            ? <span className="lf-c5-card__why lf-c6-why" id={why}>{t(av.reason, av.params)}{av.note ? ` ${t(av.note.key, av.note.params)}` : ''}</span>
            : <span className="lf-c5-card__desc">{converting && !photo ? t('Render comes when your model is ready.') : t(DESCS[slug] ?? tpl.tagline)}</span>}
          {!locked && <span className="lf-c6-chips">
            <span className="lf-c6-chip">{photo && slug === 'photo-carousel' ? t('Images only · up to {n}', { n: P3_CONFIG.carousel.maxSlides }) : tpl.durationMaxS ? t('{a}–{b} s', { a: tpl.durationS, b: tpl.durationMaxS }) : t('{n} s', { n: tpl.durationS })}</span>
            <span className="lf-c6-chip">{t(tag)}</span>
            {TPLV3_SHELL_CONFIG.recommendedSlug === slug && !photo && <span className="lf-c6-chip lf-c6-chip--reco" data-testid={`tpl-recommended-${slug}`}>{t('Recommended')}</span>}
          </span>}
          {!locked && recLine && <span className="lf-c6-reco" data-testid={`tpl-reco-line-${slug}`}><Sparkles size={14} aria-hidden />{recLine}</span>}
          {waiting && <span className="lf-c5-card__note" aria-hidden data-testid="tpl-pending">{t('Your model is still loading. This template applies as soon as it’s ready.')}</span>}
          {current && <span className="lf-c5-card__memo" data-testid="tpl-memo" hidden={!templateMemo(s)}>{templateMemo(s) ? t(templateMemo(s)!) : ''}</span>}
        </span>
        {current && <span className="lf-c6-check" aria-hidden><Check size={14} strokeWidth={3} /></span>}
      </button>
      {!photo && <button type="button" id={infoId} className="lf-c6-info" aria-label={t('Details of {name}', { name: t(tpl.name) })} aria-haspopup="dialog" data-testid={`tpl-info-${slug}`}
        onClick={(e) => onInfo(slug, e.currentTarget)}><Info size={16} aria-hidden /></button>}
      {still && !photo && !locked && !!input && !!(url || thumb?.state === 'pending') && (
        <button type="button" className="lf-c6-play" aria-label={t('Play the preview of {name}', { name: t(tpl.name) })} data-testid={`tpl-play-${slug}`} disabled={once}
          onClick={() => onPlay(slug)}><Play size={14} aria-hidden /></button>
      )}
    </div>
  );
}

/** 카드 자세히의 "What it needs" 한 줄 */
type Need = { key: string; label: string; note: string; ok: boolean };
function needsOf(sh: Shell, tpl: MediaTemplate): { rows: Need[]; locked: ReturnType<typeof templateAvailability> } {
  const { t, s, p } = sh;
  const photos = projectPhotoIds(s).length;
  const st = p.model?.state; const state: 'converting' | 'ready' | 'failed' | null = st === 'ready' || st === 'converting' || st === 'failed' ? st : null;
  const av = templateAvailability(tpl.slug, { hasSteps: buildStepsOf(p.model), modelState: state, hasModel: !!p.model, stepCount: p.model?.stepCountEarly ?? null, photos });
  const rows = tpl.needs.map((n, i): Need => {
    const model = n.kind === 'model' || n.kind === 'model-or-media';
    if (model) {
      const ok = !!p.model && p.model.state !== 'failed' || (n.kind === 'model-or-media' && photos > 0);
      return { key: `${i}`, label: n.label, ok, note: ok ? (p.model ? t('Your model is ready.') : t(n.note)) : t('Needs a 3D model') };
    }
    if (n.kind === 'build-steps') {
      const ok = buildStepsOf(p.model) === true;
      return { key: `${i}`, label: n.label, ok: ok || n.optional, note: ok || n.optional ? t(n.note) : `${t(av.ok ? n.note : (av as { reason: string }).reason)}` };
    }
    return { key: `${i}`, label: n.label, ok: true, note: t(n.note) };
  });
  return { rows, locked: av };
}

/** 카드 자세히 (F2 · F2b · F2m): 움직이는 미리보기 · 이름 · 시간 · 태그 · 설명 · 추천 · 필요한 것 · 쓰기 단추 */
function DetailsBody({ sh, tpl, still, onUse, onTry }: { sh: Shell; tpl: MediaTemplate; still: boolean; onUse: () => void; onTry: (slug: MediaTemplateSlug) => void }) {
  const { t, s, p } = sh;
  const slug = tpl.slug;
  const current = resolveTemplateSlug(s.templateSlug) === slug;
  const input = thumbInputOf(sh, slug);
  const [once, setOnce] = useState(false);
  const run = !!input && (!still || once);
  const clip = useClip(input, run, { loop: !still, onDone: () => setOnce(false) });
  const thumb = useThumb(input ?? { slug, model: { revisionId: 'none' }, aspect: s.aspect }, !!input);
  const url = clip.url ?? (thumb?.state === 'ready' ? thumb.url : null);
  const { rows, locked } = needsOf(sh, tpl);
  const rec = recommendedOf(tpl);
  const hasRec = !!(rec.mood || rec.feel || rec.variant);
  const tag = TPLV3_SHELL_CONFIG.cardTag[slug] ?? PURPOSE_NAME[tpl.purpose];
  const list = galleryTemplates(sh).filter((x) => !isPhotoTemplate(x.slug));
  const alt = !locked.ok ? list.find((x) => x.slug !== slug && x.purpose === tpl.purpose && templateAvailability(x.slug, { hasSteps: buildStepsOf(p.model), modelState: p.model?.state === 'ready' || p.model?.state === 'converting' || p.model?.state === 'failed' ? p.model.state : null, hasModel: !!p.model }).ok) ?? list.find((x) => x.slug === TPLV3_SHELL_CONFIG.recommendedSlug) : null;
  return (
    <div className="lf-c6-det" data-testid="tpl-details" data-slug={slug}>
      <span className="lf-c6-det__shot" style={{ aspectRatio: '16 / 9' } as CSSProperties}>
        {url ? <img src={url} alt="" /> : <span className="lf-c5-card__ghost" aria-hidden>{clip.failed || thumb?.state === 'failed' ? <Box size={24} /> : null}</span>}
        {run && <FrameBar idx={clip.idx} n={clip.n} slug={`details-${slug}`} />}
        {still && !!input && <button type="button" className="lf-c6-play lf-c6-play--lg" disabled={once} aria-label={t('Play the preview of {name}', { name: t(tpl.name) })} onClick={() => setOnce(true)}><Play size={16} aria-hidden /></button>}
      </span>
      <h3 className="lf-c6-det__name">{t(tpl.name)}</h3>
      <span className="lf-c6-chips"><span className="lf-c6-chip">{t('{n} s', { n: tpl.durationS })}</span><span className="lf-c6-chip">{t(tag)}</span>{TPLV3_SHELL_CONFIG.recommendedSlug === slug && <span className="lf-c6-chip lf-c6-chip--reco">{t('Recommended')}</span>}</span>
      <p className="lf-c6-det__desc">{t(tpl.description)}</p>
      {hasRec && <>
        <h4 className="lf-c6-det__h">{t('Recommended for your model')}</h4>
        <span className="lf-c6-chips">
          {rec.mood && <span className="lf-c6-chip lf-c6-chip--soft">{t('Mood · {name}', { name: t(MOOD_NAME[rec.mood]) })}</span>}
          {rec.feel && <span className="lf-c6-chip lf-c6-chip--soft">{t('Feel · {name}', { name: t(FEEL_NAME[rec.feel]) })}</span>}
          {rec.variant && <span className="lf-c6-chip lf-c6-chip--soft">{t('Variant · {name}', { name: t(rec.variant.name) })}</span>}
        </span>
        <p className="lf-caption">{t('Applied when you pick this template. You can change each one in Make it yours.')}</p>
      </>}
      <h4 className="lf-c6-det__h">{t('What it needs')}</h4>
      <ul className="lf-c6-needs">
        {rows.map((r) => (
          <li key={r.key} data-ok={r.ok || undefined}>
            {r.ok ? <CircleCheck size={16} aria-hidden /> : <Lock size={16} aria-hidden />}
            <span><b>{t(r.label)}</b><span className="lf-caption">{r.note}</span></span>
          </li>
        ))}
      </ul>
      {locked.ok
        ? (current
          ? <Button variant="secondary" disabled leadingIcon={<Check size={14} aria-hidden />} data-testid="tpl-details-use">{t('In use')}</Button>
          : <Button variant="primary" onClick={onUse} data-testid="tpl-details-use">{t('Use this template')}</Button>)
        : <>
          <Button variant="secondary" disabled leadingIcon={<Lock size={14} aria-hidden />} data-testid="tpl-details-use">{t(locked.reason, locked.params)}</Button>
          {alt && <button type="button" className="lf-c6-try" onClick={() => onTry(alt.slug)}>{t('Try {name}', { name: t(alt.name) })}</button>}
        </>}
    </div>
  );
}

/** 카드 자세히를 여는 곳: 데스크톱은 카드 옆의 떠 있는 패널(안 가린다 — Esc · 바깥을 눌러 닫고 포커스는 정보 단추로), 폰은 바닥 시트 */
function Details({ sh, slug, anchor, onClose }: { sh: Shell; slug: MediaTemplateSlug; anchor: HTMLElement; onClose: () => void }) {
  const { t, pick, phone } = sh;
  const tpl = galleryTemplates(sh).find((x) => x.slug === slug);
  const still = useStillOnly();
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const titleId = useId();
  useEffect(() => {
    if (phone) return;
    const col = anchor.closest('.lf-ed5-col') as HTMLElement | null; const r = (col ?? anchor).getBoundingClientRect(); const a = anchor.getBoundingClientRect();
    const h = box.current?.offsetHeight ?? 560;
    setPos({ left: Math.round(r.right + 8), top: Math.round(Math.max(8, Math.min(a.top - 40, window.innerHeight - h - 8))) });
  }, [anchor, phone]);
  useEffect(() => {
    if (phone) return;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const down = (e: PointerEvent) => { const n = e.target as Node; if (!box.current?.contains(n) && !anchor.contains(n)) onClose(); };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', down, true);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', down, true); anchor.focus(); };
  }, [phone]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!tpl) return null;
  const body = <DetailsBody sh={sh} tpl={tpl} still={still} onUse={() => { pick(slug); onClose(); }} onTry={(x) => { pick(x); onClose(); }} />;
  if (phone) {
    return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t(tpl.name)} closeLabel={t('Close')} className="lf-mq-sheet lf-c6-sheet"
      footer={<Button variant="primary" fullWidth onClick={onClose}>{t('Done')}</Button>}>{body}</Dialog>;
  }
  return (
    <div ref={box} role="dialog" aria-labelledby={titleId} aria-label={t(tpl.name)} tabIndex={-1} className="lf-c6-pop" style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }} data-testid="tpl-popover">
      {body}
    </div>
  );
}

/** 갤러리의 내용 (플래그가 켜진 영상 프로젝트): 목적 칩 · 3D 구역 · 사진 구역 · Blank. 데스크톱 왼쪽 칸과 폰의 Template 시트가 같이 쓴다 */
export function GalleryV3({ sh }: { sh: Shell }) {
  const { t, s, p, pick } = sh;
  const [purpose, setPurpose] = useState<PurposeChip | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [playing, setPlaying] = useState<string | null>(null);
  const [open, setOpen] = useState<{ slug: MediaTemplateSlug; el: HTMLElement } | null>(null);
  const still = useStillOnly();
  const onHover = (slug: string | null) => {
    clearTimeout(hoverTimer.current);
    if (slug === null) { setHovered(null); return; }
    hoverTimer.current = setTimeout(() => setHovered(slug), TPLV3_SHELL_CONFIG.clip.hoverDelayMs); // 포인터가 멈춘 뒤 시작한다
  };
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const list = galleryTemplates(sh);
  const photoOnly = !p.model;
  const curSlug = resolveTemplateSlug(s.templateSlug);
  // 사진만 있는 프로젝트는 3D 템플릿을 숨기지만, 이미 쓰고 있는 3D 템플릿은 고른 카드로 남긴다 (고른 것이 목록에서 사라지지 않게)
  const threeD = list.filter((x) => !x.photoFirst && (!photoOnly || x.slug === curSlug));
  const photo = list.filter((x) => x.photoFirst);
  const chips = photoOnly ? [] : PURPOSE_CHIPS.filter((c) => threeD.some((x) => purposeOf(x) === c));
  const shown = purpose && chips.includes(purpose) ? threeD.filter((x) => purposeOf(x) === purpose) : threeD;
  // Tab 정지점은 하나: 고른 카드, 보이지 않으면(거른 칩 · 숨긴 3D) 첫 카드, 빈 프로젝트는 Blank
  const visible = [...shown, ...photo].map((x) => x.slug) as string[];
  const tabStop = !s.templateSlug ? 'blank' : visible.includes(curSlug ?? '') ? (curSlug as string) : visible[0] ?? 'blank';
  const cardProps = { tabStop, sh, hovered, onHover, onInfo: (slug: string, el: HTMLElement) => setOpen((o) => (o?.slug === slug ? null : { slug: slug as MediaTemplateSlug, el })), still, playing, onPlay: setPlaying } as const;
  const section = (id: string, title: string, sub: string, n: number, body: ReactNode, testid: string) => (
    <section className="lf-c6-sec" aria-labelledby={id} data-testid={testid}>
      <div className="lf-c6-sec__head"><h3 id={id}>{title}</h3><span className="lf-c6-count" aria-label={t('{n} templates', { n })}>{n}</span></div>
      <p className="lf-caption">{sub}</p>
      {body}
    </section>
  );
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  return (
    <div className="lf-c6-gal" data-testid="tpl-gallery-v3">
      {chips.length > 0 && (
        <div className="lf-c6-chipsbar" role="group" aria-label={t('Filter templates by purpose')}>
          {chips.map((c) => <button key={c} type="button" className="lf-c6-purpose" aria-pressed={purpose === c} data-testid={`tpl-chip-${c}`} onClick={() => setPurpose(purpose === c ? null : c)}>{t(CHIP_NAME[c])}</button>)}
        </div>
      )}
      <div role="radiogroup" aria-label={t('Templates')} className="lf-c5-gal lf-c6-list" onKeyDown={radioKey}>
        {threeD.length > 0 && section(`${uid}-3d`, t('3D templates'), photoOnly ? t('Shown with your photos. Pick one to start.') : t('Shown with your model. Pick one and it’s applied.'), shown.length,
          <div className="lf-c6-cards">{shown.map((tpl) => <Card key={tpl.slug} {...cardProps} tpl={tpl} />)}</div>, 'tpl-section-3d')}
        {photo.length > 0 && section(`${uid}-photo`, t('Photo templates'), photoOnly ? t('This project starts from photos, so 3D templates are hidden.') : t('Made from the photos in this project.'), photo.length,
          <div className="lf-c6-cards">{photo.map((tpl) => <Card key={tpl.slug} {...cardProps} tpl={tpl} />)}</div>, 'tpl-section-photo')}
        {/* 새 프로젝트는 템플릿을 묻지 않으니 빈 프로젝트로 가는 길은 여기다 (한 장면만 남는다 — 글 · 음악 · 사진은 그대로) */}
        <button type="button" role="radio" aria-checked={!s.templateSlug} tabIndex={tabStop === 'blank' ? 0 : -1} className="lf-c5-card lf-c6-card lf-c6-blank" data-slug="blank" data-testid="tpl-card-blank"
          onClick={() => pick('blank')}>
          <span className="lf-c5-card__shot lf-c6-shot" data-state="blank"><span className="lf-c5-card__ghost" aria-hidden><Box size={20} /></span></span>
          <span className="lf-c5-card__body lf-c6-body"><b className="lf-c5-card__name">{t('Blank')}</b><span className="lf-c5-card__desc">{t('Start empty')}</span></span>
          {!s.templateSlug && <span className="lf-c6-check" aria-hidden><Check size={14} strokeWidth={3} /></span>}
        </button>
      </div>
      {sh.stepChoice && <ChoosePhotosDialog current={[]} cap={P3_CONFIG.steps.max} onClose={() => sh.setStepChoice(null)} onDone={(ids, fresh) => sh.applyStepChoice(ids, fresh)} />}
      {open && <Details key={open.slug} sh={sh} slug={open.slug} anchor={open.el} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** 방향키로 목록의 카드 사이를 옮긴다 (라디오 그룹 — 세로 리스트라 네 방향 모두 한 칸). Enter · Space는 버튼으로 적용 */
function radioKey(e: React.KeyboardEvent) {
  const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
  if (!d || e.altKey || e.metaKey || e.ctrlKey) return;
  const cards = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const at = cards.indexOf(document.activeElement as HTMLButtonElement); if (at < 0) return;
  e.preventDefault(); e.stopPropagation();
  cards[Math.max(0, Math.min(cards.length - 1, at + d))]?.focus();
}
