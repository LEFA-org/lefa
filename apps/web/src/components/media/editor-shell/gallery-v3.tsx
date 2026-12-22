// Media Lab 편집기 — 새 템플릿 갤러리 (템플릿 개편 S2 · MEDIA_TEMPLATES_V3 · Figma D28 F1 · F1b · F1c · F2 · F2b · 폰 F1m · F2m).
// 3D 템플릿 / 사진 템플릿 구역 + 목적 칩, 카드(시간 · 태그 · Recommended · 추천 Mood · Feel), 카드 한 장만 움직이는 미리보기, 카드 자세히.
// 움직이는 미리보기: 호버 · 포커스된 카드 한 장, 없으면 고른 카드 한 장만 — 영상이 아니라 미리보기와 같은 evaluate()로 6~8초 구간을 계속 그린다 (TemplateLoop · media-tplpreview-config).
// 움직임 줄이기에서는 정지 그림 + 재생 단추(한 바퀴 재생). 카드마다 멈춤 · 재생 단추. 숫자 · 태그 · 추천 칩은 media-tplv3-shell-config (TBD), 화면 문구는 media-tplv3-gallery 카탈로그
import { Box, Check, CircleCheck, Info, Lock, Sparkles } from 'lucide-react';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button, Dialog } from '@/ui';
import { thumbUrlAlive, type TemplateThumbInput } from '@/lib/media/thumbs';
import { LoopButton, LoopCanvas, LoopGroupProvider, useTemplateLoop } from '@/components/media/TemplateLoop';
import { TPLPREVIEW_CONFIG } from '@/lib/media-tplpreview-config';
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

/** 추천 칩의 글자들: ["Midnight", "Dynamic", "Rain"] (템플릿 메타 defaults에 있는 것만) */
function recommendedOf(tpl: MediaTemplate): { mood?: AtmosphereSlug; feel?: FeelSlug; variant?: { slug: string; name: string } } {
  const m = templateMetaOf(tpl); const d = m.defaults;
  const variant = d.variant ? m.variants.find((v) => v.slug === d.variant) : undefined;
  return { ...(d.atmosphere ? { mood: d.atmosphere } : {}), ...(d.feel ? { feel: d.feel } : {}), ...(variant ? { variant } : {}) };
}

/** 프레임 바: n칸, 지금 칸까지 켠다 */
function FrameBar({ idx, n, slug }: { idx: number; n: number; slug: string }) {
  return <span className="lf-c6-bar" aria-hidden data-testid={`tpl-card-bar-${slug}`}>{Array.from({ length: n }, (_, i) => <i key={i} data-on={i <= idx || undefined} />)}</span>;
}

/** 목록 한 줄의 카드 */
function Card({ sh, tpl, hovered, onHover, onInfo, suspended, tabStop }: {
  tabStop: string; sh: Shell; tpl: MediaTemplate; hovered: string | null; onHover: (slug: string | null) => void; onInfo: (slug: string, el: HTMLElement) => void; /** 카드 자세히가 열려 있다 — 거기서 움직이니 카드는 멈춘다 */ suspended: boolean;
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
  // 호버 · 포커스된 카드, 없으면 고른 카드 한 장만 움직인다 (편집기 묶음은 한 자리 — TPLPREVIEW_CONFIG.maxConcurrent.editor). 움직임 줄이기는 재생 단추를 누르면 한 바퀴
  const loop = useTemplateLoop({ id: slug, input: photo || locked || suspended ? null : input, pinned: current, hovered: hovered === slug });
  const moving = loop.active;
  const [ref, seen] = useInView<HTMLSpanElement>();
  const keep = useRef<string | null>(null);
  const thumb = useThumb(input ?? { slug, model: { revisionId: 'none' }, aspect: s.aspect }, !!input && seen && !photo);
  if (thumb?.state === 'ready') keep.current = thumb.url;
  const stillUrl = thumb?.state === 'ready' ? thumb.url : thumbUrlAlive(keep.current) ? keep.current : null;
  const url = stillUrl;
  const failed = !photo && !!input && thumb?.state === 'failed' && !url;
  const m = templateMetaOf(tpl); const rec = recommendedOf(tpl);
  const recLine = [rec.mood ? t(MOOD_NAME[rec.mood]) : null, rec.feel ? t(FEEL_NAME[rec.feel]) : null, rec.variant ? t(rec.variant.name) : null].filter(Boolean).join(' · ');
  const tag = TPLV3_SHELL_CONFIG.cardTag[slug] ?? PURPOSE_NAME[tpl.purpose];
  const infoId = `lf-c6-info-${slug}`;
  return (
    <div className="lf-c6-item" ref={loop.shotRef as React.RefObject<HTMLDivElement>} data-item={slug} data-moving={moving || undefined}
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
              <LoopCanvas loop={loop} slug={slug} />
              {loop.status === 'playing' && <FrameBar idx={loop.barIdx} n={TPLPREVIEW_CONFIG.barSegments} slug={slug} />}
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
      {!photo && !locked && !!input && !suspended && !!(url || thumb?.state === 'pending') && loop.status !== 'failed' && (
        <LoopButton loop={loop} name={t(tpl.name)} slug={slug} className="lf-c6-play" testid={`tpl-play-${slug}`} />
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
function DetailsBody({ sh, tpl, onUse, onTry }: { sh: Shell; tpl: MediaTemplate; onUse: () => void; onTry: (slug: MediaTemplateSlug) => void }) {
  const { t, s, p } = sh;
  const slug = tpl.slug;
  const current = resolveTemplateSlug(s.templateSlug) === slug;
  const input = thumbInputOf(sh, slug);
  const loop = useTemplateLoop({ id: `details-${slug}`, input, pinned: true, short: TPLPREVIEW_CONFIG.detailShort });
  const thumb = useThumb(input ?? { slug, model: { revisionId: 'none' }, aspect: s.aspect }, !!input);
  const url = thumb?.state === 'ready' ? thumb.url : null;
  const { rows, locked } = needsOf(sh, tpl);
  const rec = recommendedOf(tpl);
  const hasRec = !!(rec.mood || rec.feel || rec.variant);
  const tag = TPLV3_SHELL_CONFIG.cardTag[slug] ?? PURPOSE_NAME[tpl.purpose];
  const list = galleryTemplates(sh).filter((x) => !isPhotoTemplate(x.slug));
  const alt = !locked.ok ? list.find((x) => x.slug !== slug && x.purpose === tpl.purpose && templateAvailability(x.slug, { hasSteps: buildStepsOf(p.model), modelState: p.model?.state === 'ready' || p.model?.state === 'converting' || p.model?.state === 'failed' ? p.model.state : null, hasModel: !!p.model }).ok) ?? list.find((x) => x.slug === TPLV3_SHELL_CONFIG.recommendedSlug) : null;
  return (
    <div className="lf-c6-det" data-testid="tpl-details" data-slug={slug}>
      <span className="lf-c6-det__shot" ref={loop.shotRef as React.RefObject<HTMLSpanElement>} style={{ aspectRatio: '16 / 9' } as CSSProperties}>
        {url ? <img src={url} alt="" /> : <span className="lf-c5-card__ghost" aria-hidden>{loop.status === 'failed' || thumb?.state === 'failed' ? <Box size={24} /> : null}</span>}
        <LoopCanvas loop={loop} slug={`details-${slug}`} />
        {loop.status === 'playing' && <FrameBar idx={loop.barIdx} n={TPLPREVIEW_CONFIG.barSegments} slug={`details-${slug}`} />}
        {!!input && loop.status !== 'failed' && <LoopButton loop={loop} name={t(tpl.name)} slug={`details-${slug}`} className="lf-c6-play lf-c6-play--lg" testid="tpl-details-play" />}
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
  const body = <LoopGroupProvider surface="editor"><DetailsBody sh={sh} tpl={tpl} onUse={() => { pick(slug); onClose(); }} onTry={(x) => { pick(x); onClose(); }} /></LoopGroupProvider>;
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

/**
 * 고른 카드가 가려져 있으면 그 카드가 보이는 데까지만 스크롤한다 (카드가 늘어 고른 카드가 시트 · 칸 아래로 밀려도 열면 바로 보이게).
 * `scrollIntoView({ block: 'nearest' })`라 이미 보이면 아무것도 움직이지 않는다. 시트가 올라오는 동안의 애니메이션이 끝난 뒤 한 번 더 맞춘다 (끝나지 않는 반복 애니메이션은 기다리지 않는다)
 */
export function revealSelectedCard(root: HTMLElement | null) {
  const el = root?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]'); if (!el) return;
  // 브라우저가 스크롤되는 모든 조상(시트 몸통 · 화면)을 알아서 움직인다. 시트가 아래에서 올라오는 동안(애니메이션)은 자리가 아직 끝이 아니라, 끝난 뒤에 한 번 더 맞춘다
  const go = () => el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  go();
  const running = (document.getAnimations?.() ?? []).filter((a) => a.effect?.getComputedTiming().iterations !== Infinity); // 반복이 끝나지 않는 것(스피너 · 미리보기)은 기다리면 영영 안 끝난다
  if (running.length) void Promise.all(running.map((a) => a.finished.catch(() => undefined))).then(() => { if (el.isConnected) go(); });
}

/** 갤러리의 내용 (플래그가 켜진 영상 프로젝트): 목적 칩 · 3D 구역 · 사진 구역 · Blank. 데스크톱 왼쪽 칸과 폰의 Template 시트가 같이 쓴다 */
export function GalleryV3({ sh }: { sh: Shell }) {
  const { t, s, p, pick } = sh;
  const [purpose, setPurpose] = useState<PurposeChip | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState<{ slug: MediaTemplateSlug; el: HTMLElement } | null>(null);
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
  const cardProps = { tabStop, sh, hovered, onHover, onInfo: (slug: string, el: HTMLElement) => setOpen((o) => (o?.slug === slug ? null : { slug: slug as MediaTemplateSlug, el })), suspended: !!open } as const;
  const section = (id: string, title: string, sub: string, n: number, body: ReactNode, testid: string) => (
    <section className="lf-c6-sec" aria-labelledby={id} data-testid={testid}>
      <div className="lf-c6-sec__head"><h3 id={id}>{title}</h3><span className="lf-c6-count" aria-label={t('{n} templates', { n })}>{n}</span></div>
      <p className="lf-caption">{sub}</p>
      {body}
    </section>
  );
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { revealSelectedCard(root.current); }, []); // 열 때 고른 카드를 보이게 (폰 시트는 카드가 많아 고른 카드가 아래로 밀릴 수 있다)
  return (
    <LoopGroupProvider surface="editor">
    <div className="lf-c6-gal" data-testid="tpl-gallery-v3" ref={root}>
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
    </LoopGroupProvider>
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
