// Make it yours 5묶음 (템플릿 개편 S2 — 계약서 4장 · Figma FT-TV3-F3~F8, 폰 F1m~F10m): Look · Motion · Highlights · Audio · Branding + "Also in this video"의 Text · Format(· Details).
// MEDIA_TEMPLATES_V3가 켜진 영상 3D 프로젝트만 (tplv3.ts makeV3) — 꺼짐 · 이미지 · 사진 프로젝트는 makeit.tsx의 지금 묶음 그대로.
// 편집은 전부 껍데기의 edit / ed.apply (같은 이력 · 같은 자동 저장). 사람이 고른 값(Mood · Feel · Variant · 효과음)만 direction에 저장된다 — 아무것도 안 고르면 템플릿 모습.
import { Activity, ChevronDown, ChevronRight, CircleHelp, Clapperboard, Crosshair, Info, Layers, Music, Palette, RectangleHorizontal, Stamp, Type, ArrowUpRight, RotateCcw, Hammer, SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button, Chip, Dialog, SegmentedControl, Switch, useToast } from '@/ui';
import { StylePicker } from '@/components/media/StylePicker';
import { BrandApply } from '@/components/media/BrandApply';
import { LightingSelect } from '@/components/media/editor/LightingControls';
import { BG_NAME } from '@/lib/media/labels';
import { OUTRO_CONFIG } from '@api/lib/media-outro-config';
import { TPLV3_SHELL_CONFIG } from '@api/lib/media-tplv3-shell-config';
import { backgroundScope, findTemplate, templateMetaOf, outroDefaultOn, sortedScenes, updateScene, type OpResult, type ProjectSnapshot } from '@api/lib/media-scene';
import { findStyle, styleOf, previewTemplateSwitchStyled, resetVariant, applyCinematicMood } from '@api/lib/media-scene/style';
import { tourState } from '@api/lib/media-scene/tour';
import { musicOf, endingLineOf } from '@api/lib/media-quick';
import { CTA_TRACK } from '@api/lib/media-scene/ending';
import {
  PUBLIC_ATMOSPHERES, applyAtmosphere, applyFeel, atmosphereConflicts, atmosphereOf, choseLook, choseMotion, feelOf, setSfx, sfxOf, variantOf, variantsOf, type AtmosphereConflict,
} from '@api/lib/media-scene/look-motion';
import { FEEL_SLUGS, type AtmosphereSlug, type FeelSlug } from '@api/lib/media-template-v3-config';
import { useShellContext, type Shell } from './useShell';
import { TemplateGalleryContent, templateMemo } from './gallery';
import { MovedNote } from './moved-note';
import { LoopBody, hasLoopGroup } from './loop-section';
import { StoryBody, hasStoryGroup, storySummary } from './story-section';
import { ExaBody, exaSummary, hasExaGroup } from './exa-section';
import { AsmBody, asmSummary, hasAsmGroup } from './asm-section';
import { AspectPicker, FrontRow, StoryboardPart } from './template-parts';
import { sceneName } from '@/lib/media/scene-name';
import { TourBody, TourPicker, hasTourGroup } from './tour-section';
import { BackgroundPicker, BuildBody, DetailsBody, FormatBody, LogoBit, ModelCard, SoundBody, WordsBody, hasBuildGroup } from './makeit';
import '@/styles/media-d5-makeit.css';
import '@/styles/media-tplv3-shell.css';

/** V3 묶음. id는 localStorage의 기억 값이자 기존 E2E의 data-testid(mi-<id>)다: sound의 제목은 Audio, words의 제목은 Text */
export const V3_GROUPS = ['look', 'motion', 'highlights', 'sound', 'branding'] as const;
export const V3_ALSO = ['words', 'format', 'details'] as const;
export type V3Id = (typeof V3_GROUPS)[number] | (typeof V3_ALSO)[number];
const ALL: readonly V3Id[] = [...V3_GROUPS, ...V3_ALSO];
const openKey = (slug: string | null) => `${TPLV3_SHELL_CONFIG.openKeyPrefix}:${slug ?? 'blank'}`;
function rememberedOpen(slug: string | null): V3Id | null | undefined {
  try { const v = localStorage.getItem(openKey(slug)); if (v === '') return null; return (ALL as readonly string[]).includes(v ?? '') ? (v as V3Id) : undefined; } catch { return undefined; }
}
function rememberOpen(slug: string | null, id: V3Id | null) { try { localStorage.setItem(openKey(slug), id ?? ''); } catch { /* 기억만 안 하는 것 */ } }
/** 처음 열 때 펼쳐 두는 묶음 (기억이 먼저): 설명서 홍보는 엔딩 문구(Text), 조립이 있는 쇼케이스는 "Build the model first"가 있는 Motion, 모델 투어는 Highlights */
const DEFAULT_OPEN: Partial<Record<string, V3Id>> = { 'hero-reveal': 'highlights', 'infinite-loop': 'motion', 'build-story': 'motion', assembly: 'motion' };

const MOOD_NAME: Record<AtmosphereSlug, string> = { midnight: 'Midnight', pure: 'Pure', motorsport: 'Motorsport', 'golden-hour': 'Golden Hour', industrial: 'Industrial' };
const MOOD_DESC: Record<AtmosphereSlug, string> = {
  midnight: 'Midnight: Deep dark backdrop, cool rim light. Changes the backdrop and light. Text and camera stay with Style.',
  pure: 'Pure: Clean white backdrop, soft even light. Changes the backdrop and light. Text and camera stay with Style.',
  motorsport: 'Motorsport: Bold red backdrop, hard side light. Changes the backdrop and light. Text and camera stay with Style.',
  'golden-hour': 'Golden Hour: Warm backdrop, low sun. Changes the backdrop and light. Text and camera stay with Style.',
  industrial: 'Industrial: Grey concrete backdrop, flat light. Changes the backdrop and light. Text and camera stay with Style.',
};
const FEEL_NAME: Record<FeelSlug, string> = { calm: 'Smooth', balanced: 'Dynamic', bold: 'Aggressive' };
const FEEL_DESC: Record<FeelSlug, string> = { calm: 'Slow, gentle camera moves.', balanced: 'Lively camera moves.', bold: 'Big, fast camera moves.' };
const TITLE: Record<V3Id, string> = { look: 'Look', motion: 'Motion', highlights: 'Highlights', sound: 'Audio', branding: 'Logo & ending', words: 'Text', format: 'Format', details: 'Details' };
const ICON: Record<V3Id, ReactNode> = {
  look: <Palette size={20} />, motion: <Activity size={20} />, highlights: <Crosshair size={20} />, sound: <Music size={20} />, branding: <Stamp size={20} />,
  words: <Type size={20} />, format: <RectangleHorizontal size={20} />, details: <SlidersHorizontal size={20} />,
};

// ── 요약 줄 (닫힌 머리글 · 폰 More 시트의 줄)
const feelNow = (s: ProjectSnapshot): FeelSlug => feelOf(s) ?? templateMetaOf(findTemplate(s.templateSlug ?? '')).defaults.feel ?? 'balanced';
const moodNow = (s: ProjectSnapshot): AtmosphereSlug | null => atmosphereOf(s) ?? templateMetaOf(findTemplate(s.templateSlug ?? '')).defaults.atmosphere ?? null;
function highlightsSummary(sh: Shell): string {
  const { t, s, facts } = sh;
  if (hasTourGroup(sh)) { const st = tourState(s, facts); return `${st.closeUps === 1 ? t('1 close-up') : t('{n} close-ups', { n: st.closeUps })} · ${st.setByYou > 0 ? t.ctx('yours', 'close-up pick') : t.ctx('auto', 'close-up pick')}`; }
  const n = s.direction?.poi?.filter(Boolean).length ?? 0;
  return n ? `${n === 1 ? t('1 close-up') : t('{n} close-ups', { n })} · ${t.ctx('auto', 'close-up pick')}` : t('No close-ups in this template');
}
const SUM: Record<V3Id, (sh: Shell) => string | null> = {
  look: ({ t, s }) => {
    const scope = backgroundScope(s); const bg = scope.project ?? scope.base ?? 'studio_dark'; const mood = moodNow(s);
    return `${t(findStyle(styleOf(s))?.name ?? 'None')} · ${mood ? t(MOOD_NAME[mood]) : t(BG_NAME[bg])}`;
  },
  motion: ({ t, s }) => { const v = hasAsmGroup({ s }) ? null : variantOf(s); const name = v ? variantsOf(s).find((x) => x.slug === v)?.name : null; return [t(FEEL_NAME[feelNow(s)]), name ? t(name) : null, ...(hasStoryGroup({ s }) ? storySummary({ t, s }) : []), ...(hasExaGroup({ s }) ? exaSummary({ t, s }) : []), ...(hasAsmGroup({ s }) ? asmSummary({ t, s }) : [])].filter(Boolean).join(' · '); },
  highlights: highlightsSummary,
  sound: ({ t, s, files }) => {
    const m = musicOf(s); const sfx = sfxOf(s);
    return [m ? files[m]?.name || t('Music') : t('No music'), TPLV3_SHELL_CONFIG.sfxEngineReady ? ((sfx?.on ?? true) ? t('effects on') : t('effects off')) : null].filter(Boolean).join(' · ');
  },
  // 실제 값: 저장한 키트를 입혔으면 그 이름, 아니면 로고가 있나 (없어도 영상은 만들어진다)
  branding: ({ t, s, p }) => `${s.brand?.name ?? (p.assets.some((a) => a.role === 'logo' && a.kind === 'image' && a.status === 'ready') ? t('Your logo') : t('No logo yet'))} · ${outroDefaultOn(s.templateSlug) ? t('ending on') : t('ending off')}`,
  words: (sh) => (sh.s.work.title ? [sh.s.work.title, sh.s.work.creator].filter(Boolean).join(' · ') : sh.t('None')),
  format: ({ t, s }) => { const tpl = findTemplate(s.templateSlug ?? ''); const n = Math.round((s.durationFrames / s.fps) * 10) / 10; return `${s.aspect} · ${tpl && tpl.durationS === n ? t('{n} s (template length)', { n }) : t('{n} s', { n })}`; },
  details: ({ t, s }) => (s.scenes.some((sc) => sc.kind === 'model') ? t('Camera path and photos') : t('Photos, a logo or other details.')),
};
/** 사람이 이 묶음에서 직접 고른 값이 있나 (머리글 아이콘의 점 — 템플릿 추천에는 점이 없다) */
const CHOSE: Partial<Record<V3Id, (s: ProjectSnapshot) => boolean>> = {
  look: choseLook, motion: choseMotion, sound: (s) => !!musicOf(s) || !!s.direction?.sfx, branding: (s) => !!s.brand,
};

// ── Mood 고르기 (Style의 useStylePick과 같은 모양: 사람이 바꿔 둔 배경 · 조명을 바꿀 때만 먼저 묻는다)
function useMoodPick(sh: Shell) {
  const { t, s, ed, play } = sh; const { toast } = useToast();
  const [ask, setAsk] = useState<{ slug: AtmosphereSlug | null; conflicts: AtmosphereConflict[] } | null>(null);
  const apply = (slug: AtmosphereSlug | null, replaceCustom: boolean) => {
    // Cinematic은 Mood가 장면의 빛 · 카메라 속도 · 후처리까지 정한다: 배경만 칠하지 않고 direction.atmosphere에 쓴 뒤 템플릿을 다시 짠다
    const r = ed.apply((x) => (x.templateSlug === 'cinematic' ? applyCinematicMood(x, slug, { model: sh.modelInfo, hasBuildSteps: !!sh.p.model?.steps }) : applyAtmosphere(x, slug, { replaceCustom })));
    setAsk(null);
    if (!r.ok) return;
    play.seek(0);
    toast({ title: slug ? t('Mood: {name}', { name: t(MOOD_NAME[slug]) }) : t('Mood removed'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } });
  };
  const pick = (slug: AtmosphereSlug | null) => {
    if (slug === atmosphereOf(s)) return;
    const conflicts = s.templateSlug === 'cinematic' ? [] : atmosphereConflicts(s, slug);
    if (conflicts.length) setAsk({ slug, conflicts }); else apply(slug, false);
  };
  const dialog = ask ? <MoodAskDialog slug={ask.slug} conflicts={ask.conflicts} onKeep={() => apply(ask.slug, false)} onReplace={() => apply(ask.slug, true)} onCancel={() => setAsk(null)} /> : null;
  return { pick, dialog };
}
function MoodAskDialog({ slug, conflicts, onKeep, onReplace, onCancel }: { slug: AtmosphereSlug | null; conflicts: AtmosphereConflict[]; onKeep: () => void; onReplace: () => void; onCancel: () => void }) {
  const { t } = useShellContext();
  const name = slug ? t(MOOD_NAME[slug]) : t('Default');
  const what = conflicts.length === 2 ? t('You set the background and lighting yourself.') : conflicts[0] === 'background' ? t('You set the background yourself.') : t('You set the lighting yourself.');
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCancel(); }} size="sm" title={slug ? t('Use {name} for everything?', { name }) : t('Go back to the template look?')} closeLabel={t('Close')}
      description={<>{what} {slug ? t('Keep yours, or use the mood’s for those too?') : t('Keep yours, or use the template’s for those too?')}</>}
      footer={<>
        <Button variant="secondary" onClick={onCancel}>{t('Cancel')}</Button>
        <Button variant="secondary" onClick={onReplace} data-testid="mood-replace">{slug ? t('Use the mood’s') : t('Use the template’s')}</Button>
        <Button variant="primary" onClick={onKeep} data-testid="mood-keep">{t('Keep mine')}</Button>
      </>} />
  );
}

/* ── Look (F4 · F4b): Style · Mood · Background · Lighting */
function LookBodyV3({ sh }: { sh: Shell }) {
  const { t, s, style, suggested, edit } = sh;
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const mood = useMoodPick(sh);
  const now = atmosphereOf(s); const rec = templateMetaOf(findTemplate(s.templateSlug ?? '')).defaults.atmosphere;
  const shown = now ?? rec ?? null;
  const models = s.scenes.filter((x) => x.kind === 'model');
  const first = models[0];
  return (
    <div className="lf-mi-look" data-testid="mi-look-body">
      <span className="lf-mi-rowhead" id={`${uid}-style`}><span className="lf-mi-label">{t.ctx('Style', 'video')}</span><span className="lf-mi-scope" aria-hidden><Layers size={14} />{t('All scenes')}</span></span>
      <StylePicker snapshot={s} suggested={suggested} onPick={style.pick} labelledBy={`${uid}-style`} />
      <span className="lf-mi-rowhead" id={`${uid}-mood`}><span className="lf-mi-label">{t('Mood')}</span><span className="lf-mi-scope" aria-hidden><Layers size={14} />{t('All scenes')}</span></span>
      <div className="lf-style__chips" role="group" aria-labelledby={`${uid}-mood`} data-testid="mood-chips" data-mood={now ?? 'default'}>
        {PUBLIC_ATMOSPHERES.map((m) => (
          <Chip key={m} selected={shown === m} onClick={() => mood.pick(m)} data-mood={m}>
            <span className="lf-v3-dot" style={{ background: TPLV3_SHELL_CONFIG.atmosphere[m]!.swatch }} aria-hidden />{t(MOOD_NAME[m])}
            {rec === m && <span className="lf-style__tag lf-v3-rec">{t('Recommended')}</span>}
          </Chip>
        ))}
        <Chip selected={!shown} onClick={() => mood.pick(null)} data-mood="default">{t('Default')}</Chip>
      </div>
      <p className="lf-caption lf-style__desc" data-testid="mood-desc">{shown ? t(MOOD_DESC[shown]) : t('The template’s own backdrop and light.')}</p>
      <BackgroundPicker sh={sh} />
      {first && (
        <div className="lf-mi-row">
          <label htmlFor={`${uid}-light`}>{t('Lighting')}</label>
          <LightingSelect id={`${uid}-light`} scene={first} update={(patch, key) => edit((x) => models.reduce<OpResult>((r, sc) => (r.ok ? updateScene(r.snapshot, sc.id, { environment: { ...sc.environment, lighting: patch.environment.lighting } }) : r), { ok: true, snapshot: x }), key)} />
        </div>
      )}
      <p className="lf-caption">{t('A mood sets the light. Pick a light here to replace it.')}</p>
      {mood.dialog}
    </div>
  );
}

/* ── Motion (F5): Staged build 안내 · Feel · Variant · 추천 줄 + Reset · Build(Build the model first · 길이 · 조립 방향) */
function MotionBody({ sh }: { sh: Shell }) {
  const { t, s, edit, ed, play } = sh; const { toast } = useToast();
  const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const tpl = findTemplate(s.templateSlug ?? ''); const meta = templateMetaOf(tpl);
  const staged = templateMemo(s) === 'Your file has no build steps, so this shows the look, not the real order.';
  const feel = feelNow(s); const variants = variantsOf(s); const variant = variantOf(s) ?? meta.defaults.variant ?? null;
  const rec = [meta.defaults.atmosphere ? t(MOOD_NAME[meta.defaults.atmosphere]) : null, meta.defaults.feel ? t(FEEL_NAME[meta.defaults.feel]) : null,
    meta.defaults.variant ? t(variants.find((v) => v.slug === meta.defaults.variant)?.name ?? meta.defaults.variant) : null].filter(Boolean).join(' · ');
  const chosen = choseMotion(s) || !!s.direction?.atmosphere;
  const done = (title: string) => { play.seek(0); toast({ title, tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } }); };
  return (
    <div className="lf-v3-motion" data-testid="mi-motion-body">
      {hasAsmGroup(sh) && <><AsmBody /><hr className="lf-tr-hr" /></>} {/* 조립: 조립 스타일 (설명서처럼 · 퍼져서 모이기) — 이 템플릿의 Variant는 여기서 고른다 */}
      {staged && <div className="lf-v3-staged" data-testid="mi-staged"><b><Hammer size={14} aria-hidden />{t('Staged build')}</b><span>{t('Your file has no build steps, so this shows the look, not the real order. The video does not say so.')}</span></div>}
      <span className="lf-mi-rowhead" id={`${uid}-feel`}><span className="lf-mi-label">{t('Feel')}</span><span className="lf-mi-scope" aria-hidden><Layers size={14} />{t('All scenes')}</span></span>
      <div data-testid="feel-seg"><SegmentedControl<FeelSlug> aria-label={t('Feel')} size="md" fullWidth value={feel}
        options={FEEL_SLUGS.map((f) => ({ value: f, label: t(FEEL_NAME[f]) }))}
        onValueChange={(v) => { if (v === feelOf(s)) return; const r = ed.apply((x) => applyFeel(x, v)); if (r.ok) done(t('Feel: {name}', { name: t(FEEL_NAME[v]) })); else edit((x) => applyFeel(x, v)); }} /></div>
      <p className="lf-caption" data-testid="feel-desc">{t(FEEL_DESC[feel])}</p>
      {variants.length > 0 && !hasLoopGroup(sh) && !hasAsmGroup(sh) && <>
        <span className="lf-mi-rowhead" id={`${uid}-var`}><span className="lf-mi-label">{t('Variant')}</span><span className="lf-v3-tplbadge"><Clapperboard size={14} aria-hidden />{t('This template')}</span></span>
        <div className="lf-style__chips" role="group" aria-labelledby={`${uid}-var`} data-testid="variant-chips">
          {variants.map((v) => (
            <Chip key={v.slug} selected={variant === v.slug} onClick={() => { if (v.slug === variant) return; if (!tpl) return; edit((x) => ({ ok: true as const, snapshot: previewTemplateSwitchStyled(x, tpl.slug, { model: sh.modelInfo, hasBuildSteps: !!sh.p.model?.steps, variant: v.slug }).snapshot })); done(t('Variant: {name}', { name: t(v.name) })); }} data-variant={v.slug}>
              {t(v.name)}{meta.defaults.variant === v.slug && <span className="lf-style__tag lf-v3-rec">{t('Recommended')}</span>}
            </Chip>
          ))}
        </div>
      </>}
      {(rec || chosen) && (
        <div className="lf-v3-rec-row" data-testid="mi-recommended">
          <span className="lf-caption">{rec ? <><Info size={14} aria-hidden />{t('Recommended: {list}', { list: rec })}</> : null}</span>
          <Button size="sm" variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={!chosen} data-testid="motion-reset"
            onClick={() => { const r = ed.apply((x) => { let y = x; for (const op of [(z: ProjectSnapshot) => applyFeel(z, null), (z: ProjectSnapshot) => resetVariant(z, { model: sh.modelInfo, hasBuildSteps: !!sh.p.model?.steps }), (z: ProjectSnapshot) => applyAtmosphere(z, null)]) { const o = op(y); if (o.ok) y = o.snapshot; } return { ok: true, snapshot: y }; }); if (r.ok) done(t('Back to the template’s look and moves')); }}>{t.ctx('Reset', 'template')}</Button>
        </div>
      )}
      {hasLoopGroup(sh) && <><hr className="lf-tr-hr" /><LoopBody /></>} {/* Infinite Loop: Variant와 이음새 점검은 S4의 Loop 본문이 맡는다 */}
      {hasExaGroup(sh) && <><hr className="lf-tr-hr" /><ExaBody /></>} {/* Exploded Assembly: 분해 거리 · 분해로 끝내기 */}
      {hasStoryGroup(sh) && <><hr className="lf-tr-hr" /><StoryBody /></>} {/* Build Story: 단계 표시 · 이전 부품 반투명 · 서브모델 완성에서 멈춤 (S14) */}
      {hasBuildGroup(sh) && <><hr className="lf-tr-hr" /><BuildBody sh={sh} /></>}
    </div>
  );
}

/* ── Highlights (F6): 모델 투어는 지금의 Tour 본문, 그 밖의 템플릿은 템플릿이 고른 클로즈업 수만 알린다 */
function HighlightsBody({ onChange }: { onChange?: (spot: number) => void }) {
  const sh = useShellContext(); const { t } = sh;
  if (hasTourGroup(sh)) return <div data-testid="mi-tour"><TourBody {...(onChange ? { onChange } : {})} /></div>;
  const n = sh.s.direction?.poi?.filter(Boolean).length ?? 0;
  return (
    <div className="lf-v3-highlights" data-testid="mi-highlights-body">
      <p className="lf-tr-info"><Info size={16} aria-hidden />{n ? t('This template picks the close-ups for you. Model Tour lets you choose them.') : t('This template has no close-ups. Model Tour lets you choose them.')}</p>
    </div>
  );
}

/* ── Audio (F7): 음악 + 효과음(엔진이 생기면) */
function AudioBody({ sh }: { sh: Shell }) {
  const { t, s, edit } = sh; const uid = useId().replace(/[^A-Za-z0-9-]/g, '');
  const sfx = sfxOf(s) ?? { on: true, volume: TPLV3_SHELL_CONFIG.sfxDefaultVolume };
  return (
    <div className="lf-v3-audio">
      <SoundBody sh={sh} id="mi-sound-body" />
      {TPLV3_SHELL_CONFIG.sfxEngineReady && (
        <div className="lf-v3-sfx" data-testid="mi-sfx">
          <Switch label={t('Sound effects')} checked={sfx.on} onChange={(e) => { const on = e.currentTarget.checked; edit((x) => setSfx(x, { on, volume: sfx.volume })); }} />
          <span className="lf-caption">{t('Clicks, whooshes and impacts, made on this device to match each move.')}</span>
          <div className="lf-mi-row"><label htmlFor={`${uid}-v`}>{t('Effects volume')}</label><output htmlFor={`${uid}-v`}>{Math.round(sfx.volume * 100)}%</output></div>
          <input id={`${uid}-v`} type="range" min={0} max={100} step={5} value={Math.round(sfx.volume * 100)} disabled={!sfx.on} onChange={(e) => { const volume = Number(e.currentTarget.value) / 100; edit((x) => setSfx(x, { on: sfx.on, volume }), 'sfx-volume'); }} />
        </div>
      )}
    </div>
  );
}

/* ── Logo & ending (F8): 로고 · 엔딩(내보내기에서 켜고 끈다) · 저장해 둔 키트(선택). 아무것도 안 해도 영상은 된다 */
function BrandingBody({ sh }: { sh: Shell }) {
  const { t, s, p, ed, exportHref, openExport } = sh;
  const logo = p.assets.find((a) => a.role === 'logo' && a.kind === 'image' && a.status === 'ready') ?? null;
  const on = outroDefaultOn(s.templateSlug);
  return (
    <div className="lf-v3-branding" data-testid="mi-branding-body">
      <div><LogoBit logo={logo} /></div>
      <p className="lf-caption">{logo ? t('Your logo sits over the video.') : t('A logo is optional. Add one and it sits over the video.')}</p>
      <button type="button" className="lf-v3-ending" data-on={on || undefined} data-testid="mi-ending-card" onClick={() => void openExport(exportHref())}>
        <span className="lf-v3-ending__pic" aria-hidden><Stamp size={20} /></span>
        <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
          <b>{on ? t('“Made with LEFA” ending is on') : t('“Made with LEFA” ending is off')}</b>
          <span className="lf-caption">{on ? t('Adds {n} s to the end of the video. Change it in Export.', { n: OUTRO_CONFIG.seconds }) : t('Add it from Export. It adds {n} s to the end of the video.', { n: OUTRO_CONFIG.seconds })}</span>
        </span>
        <ArrowUpRight size={16} aria-hidden />
      </button>
      <span className="lf-mi-rowhead"><span className="lf-mi-label">{t('Saved kit')}</span><span className="lf-mi-scope" aria-hidden><Layers size={14} />{t('All scenes')}</span></span>
      <BrandApply snapshot={s} run={(f) => {
        const r = ed.apply(f); // 키트의 끝맺는 말이 엔딩 문구 줄을 채우면 미리보기가 엔딩으로 가서 보여 준다
        if (r.ok && endingLineOf(r.snapshot) !== endingLineOf(s)) sh.reveal(r.snapshot, (_c, tr) => tr.id === CTA_TRACK);
        return r;
      }} />
    </div>
  );
}

const BODY: Record<V3Id, (sh: Shell, onChange?: (spot: number) => void) => ReactNode> = {
  look: (sh) => <LookBodyV3 sh={sh} />, motion: (sh) => <MotionBody sh={sh} />, highlights: (_sh, onChange) => <HighlightsBody {...(onChange ? { onChange } : {})} />,
  sound: (sh) => <AudioBody sh={sh} />, branding: (sh) => <BrandingBody sh={sh} />,
  words: (sh) => <WordsBody sh={sh} id="mi-words-body" />, format: (sh) => <FormatBody sh={sh} />, details: (sh) => <DetailsBody sh={sh} />,
};

/** 접히는 묶음 하나 (머리글 64px: 아이콘 · 이름 · 값 한 줄 · 셰브론 / 내가 바꾼 값이면 아이콘 모서리에 점) */
function V3Group({ sh, id, open, onToggle }: { sh: Shell; id: V3Id; open: boolean; onToggle: () => void }) {
  const { t } = sh; const bodyId = `mi-${id}-body`; const sum = SUM[id](sh); const chose = CHOSE[id]?.(sh.s);
  return (
    <section className="lf-mi-group lf-v3-group" data-testid={`mi-${id}`} data-open={open || undefined}>
      <button type="button" className="lf-mi-group__head" aria-expanded={open} aria-controls={open ? bodyId : undefined} data-testid={`mi-${id}-toggle`} onClick={onToggle}>
        <span className="lf-mi-group__icon" aria-hidden>{ICON[id]}{chose && <span className="lf-v3-chose" data-testid={`mi-${id}-chose`} />}</span>
        <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
          <span className="lf-mi-group__t">{t(TITLE[id])}</span>
          {!open && sum && <span className="lf-mi-group__sum" title={sum}><span className="lf-clamp1">{sum}</span></span>}
        </span>
        <span className="lf-mi-group__chev" aria-hidden><ChevronDown size={20} /></span>
      </button>
      {open && <div id={bodyId} className="lf-mi-group__body">{BODY[id](sh)}</div>}
    </section>
  );
}

/** 오른쪽 360 (데스크톱) — F3 */
export function MakeItYoursV3({ sh }: { sh: Shell }) {
  const { t, setMode } = sh;
  const slug = sh.s.templateSlug;
  const [open, setOpen] = useState<V3Id | null>(() => rememberedOpen(slug) ?? DEFAULT_OPEN[findTemplate(slug ?? '')?.slug ?? ''] ?? (findTemplate(slug ?? '') && hasBuildGroup(sh) && slug === 'cinematic-reveal' ? 'motion' : null));
  const toggle = (id: V3Id) => { const next = open === id ? null : id; rememberOpen(slug, next); setOpen(next); };
  // 모델을 늦게 불러와 Build 묶음(조립 순서)이 나중에 생기면, 사람이 아직 안 건드린 때에 한해 Motion을 펼친다
  const buildKnown = slug === 'cinematic-reveal' && hasBuildGroup(sh);
  useEffect(() => { if (buildKnown && open === null && rememberedOpen(slug) === undefined) setOpen('motion'); }, [buildKnown]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sh.closingAsk && open !== 'words') setOpen('words'); }, [sh.closingAsk]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <aside className="lf-ed5-col lf-ed5-col--right lf-mi" aria-label={t('Make it yours')} data-testid="make-it-yours" data-v3>
      <div className="lf-mi-head"><h2>{t('Make it yours')}</h2><p className="lf-caption">{t('Changes show in the preview right away.')}</p></div>
      <ModelCard />
      <MovedNote />
      <FrontRow />
      {V3_GROUPS.map((id) => <V3Group key={id} sh={sh} id={id} open={open === id} onToggle={() => toggle(id)} />)}
      <p className="lf-v3-also" id="mi-also">{t('Also in this video')}</p>
      {V3_ALSO.map((id) => <V3Group key={id} sh={sh} id={id} open={open === id} onToggle={() => toggle(id)} />)}
      <div className="lf-ed5-fine">
        <Button variant="secondary" size="lg" fullWidth onClick={() => setMode('fine')} data-testid="to-fine-tune">{t('Fine-tune')}</Button>
        <span className="lf-caption">{t('Advanced: timeline, camera keyframes, light and each text clip.')}</span>
      </div>
    </aside>
  );
}

/* ── 폰 (F1m~F10m): 아래 탭 Template · Look · Motion · Audio · More가 여는 바닥 시트. More의 줄(Highlights · Branding · Text · Format · Details)은 그 묶음의 시트로 간다 */
export type V3Sheet = 'template' | 'style' | 'motion' | 'music' | 'more' | 'highlights' | 'branding' | 'text' | 'format' | 'details' | 'scenes';
const SHEET_ID: Record<string, V3Id> = { style: 'look', motion: 'motion', music: 'sound', highlights: 'highlights', branding: 'branding', text: 'words', format: 'format', details: 'details' };
/** 폰 More의 줄: Details(카메라 경로 · 정면 · 사진 추가)는 예전 폰처럼 Format 시트 안에 있다 (시트가 둘로 나뉘지 않게) */
const MORE: V3Id[] = ['highlights', 'branding', 'words', 'format'];
export const MORE_SHEETS = new Set<string>(['more', 'highlights', 'branding', 'text', 'format', 'details', 'scenes']);

export function MakeItSheetV3({ sheet, setSheet, onTour }: { sheet: string | null; setSheet: (s: string | null) => void; onTour?: () => void }) {
  const sh = useShellContext(); const { t, setMode } = sh;
  const [picking, setPicking] = useState<number | null>(null); // 클로즈업 고르기: Highlights 시트를 닫고 바닥 시트 하나로 연다 (시트 위에 시트를 겹치지 않는다)
  const done = () => setSheet(null);
  if (picking !== null) return <TourPicker spot={picking} onClose={() => { setPicking(null); setSheet('highlights'); }} />;
  if (!sheet) return null;
  let title: string; let body: ReactNode;
  if (sheet === 'template') { title = t('Templates'); body = <TemplateSheetBody sh={sh} />; }
  else if (sheet === 'more') {
    title = t('More');
    body = <div className="lf-v3-more" data-testid="mi-more">
      <ul className="lf-v3-more__list">
        {MORE.map((id) => {
          const key = Object.entries(SHEET_ID).find(([, v]) => v === id)![0];
          return <li key={id}><button type="button" className="lf-v3-more__row" data-testid={`mi-more-${id}`} aria-haspopup="dialog" onClick={() => setSheet(key)}>
            <span className="lf-v3-more__icon" aria-hidden>{ICON[id]}</span>
            <b>{t(TITLE[id])}</b>
            <ChevronRight size={20} aria-hidden /></button></li>;
        })}
        {/* 장면 목록(넣기 · 복제 · 지우기 · 길이)은 폰에서 여기 한 곳이다 — 데스크톱은 미리보기 아래 장면 띠 (시안에 없는 줄: 기능 보존) */}
        <li><button type="button" className="lf-v3-more__row" data-testid="mi-more-scenes" aria-haspopup="dialog" onClick={() => setSheet('scenes')}>
          <span className="lf-v3-more__icon" aria-hidden><Layers size={20} /></span>
          <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{t('Scenes')}</b><span className="lf-caption lf-clamp1">{sortedScenes(sh.s.scenes).map((x) => sceneName(t, x)).join(', ')}</span></span>
          <ChevronRight size={20} aria-hidden /></button></li>
        {onTour && <li className="lf-v3-more__tour"><button type="button" className="lf-v3-more__row" data-testid="tour-replay" aria-haspopup="dialog" onClick={onTour}>
          <span className="lf-v3-more__icon" aria-hidden><CircleHelp size={20} /></span>
          <b>{t('Replay the tour')}</b></button></li>}
      </ul>
      <Button variant="secondary" size="lg" fullWidth onClick={() => setMode('fine')} data-testid="to-fine-tune">{t('Fine-tune')}</Button>
      <span className="lf-caption">{t('Advanced: timeline, camera keyframes, light and each text clip.')}</span>
    </div>;
  } else if (sheet === 'scenes') { title = t('Scenes'); body = <StoryboardPart compact />; }
  else {
    const id = SHEET_ID[sheet]; if (!id) return null;
    title = t(TITLE[id]); body = id === 'format' ? <><AspectPicker /><FormatBody sh={sh} /><div className="lf-mi-sheet__details"><DetailsBody sh={sh} /></div></> : BODY[id](sh, id === 'highlights' ? (spot) => { setSheet(null); setPicking(spot); } : undefined);
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) done(); }} title={title} closeLabel={t('Close')} className="lf-mq-sheet lf-mi-sheet lf-v3-sheet" data-testid={`v3-sheet-${sheet}`}
      footer={sheet === 'more' ? undefined : <Button variant="primary" fullWidth onClick={done}>{t('Done')}</Button>}>
      {body}
    </Dialog>
  );
}
function TemplateSheetBody({ sh }: { sh: Shell }) {
  // A가 만드는 갤러리 내용 (칩 · 구역 · 카드)을 그대로 — 폰은 미리보기만 위에 두고 모든 편집이 시트다
  return <div data-testid="v3-template-sheet"><MovedNote /><FrontRow /><TemplateGalleryContent sh={sh} /></div>;
}
