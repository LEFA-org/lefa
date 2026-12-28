// 편집기 Inspector "Scene" 탭 (D4 MLE01 오른쪽 · MLM03 휴대폰 카드): 고른 장면의 이름 · 길이(Timing) · 보이는 것(Source: 모델 · 사진) · 배경과 템플릿 모습(Look) · 들어오는 전환 · 이 장면의 안전영역.
// 바꾸는 것은 모두 dispatch(op) — 한 번이 되돌리기 한 단계, 자동 저장. 규칙(길이 · 전환 한도 · 자산)은 media-scene ops · media-editor-scene이 지킨다.
// compact(휴대폰 시트 · 카드): MLM03처럼 길이 · 배경 · 조명 · 전환, 44px 목표. 조명(ML-018)은 프리셋 · 밝기 · 방향 · 초기화 — 미리보기 · 내보내기가 같은 빛(media-scene lighting)으로 그린다
import { createContext, useContext, useId, useState } from 'react';
import { Button, Field, Input, NativeSelect, Switch } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { BACKGROUNDS, BG_NAME } from '@/lib/media/labels';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { applyTemplateLook, assetChoices, type AssetChoice, sceneSource, setSceneSource, templateLookOf } from '@api/lib/media-editor-scene';
import {
  MEDIA_BACKGROUNDS, MEDIA_TEMPLATES, SCENE_LIMITS, secondsToFrames, sortedScenes, transitionChoiceOf,
  type MediaBackground, type MediaTemplateSlug, type ProjectSnapshot, type Scene,
} from '@api/lib/media-scene';
import { clock } from './time';
import { MediaClipFields } from './MediaClipFields';
import { TRANSITION_NAME, TransitionPicker } from './TransitionPicker';
import { TransitionSheet } from './TransitionSheet';
import { LightingRows, LightingSelect } from './LightingControls';
import { SequenceSection, hasSequenceSection } from './SequencePanel';
import type { EditorOp, EditorPanelProps, EditorSelection } from './panels';
import { BrandApply, BrandContext } from '@/components/media/BrandApply';
import Link from '@/components/Link';
import { findStyle, styleOf } from '@api/lib/media-scene/style';
import { ASM_SLUG } from '@api/lib/media-assembly-config';
import '@/styles/media-style.css';
import { sceneName } from '@/lib/media/scene-name';
import { maxTotalSecondsFor } from '@api/lib/media-length-config';

const SCENE_BACKGROUNDS = MEDIA_BACKGROUNDS.filter((b) => b !== 'transparent');

/** 보기 설정 (저장하지 않는다): 장면마다 안전영역 켜고 끄기. 편집기가 준다 — 없으면 그 줄을 그리지 않는다 */
export type SceneView = { safeZoneOn: boolean; safeZone: (sceneId: string) => boolean; setSafeZone: (sceneId: string, on: boolean) => void };
export const SceneViewContext = createContext<SceneView | null>(null);

/** 패널이 다루는 장면: 고른 장면(애니메이션이면 그 장면) → 재생 헤드가 있는 장면 → 첫 장면 (편집기 머리와 같은 규칙) */
export function panelScene(s: ProjectSnapshot, sel: EditorSelection, frame: number): Scene | null {
  const scenes = sortedScenes(s.scenes);
  const id = sel?.kind === 'scene' ? sel.id : sel?.kind === 'animation' ? sel.sceneId : null;
  return scenes.find((x) => x.id === id) ?? scenes.find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames) ?? scenes[0] ?? null;
}

/** "Elephant v4" · 사진 이름 (작품에서 가져온 사진은 이름이 없다 → "Photo 2") */
export const choiceName = (t: T, c: AssetChoice, all: AssetChoice[]) => c.kind === 'model'
  ? (c.version ? t('{name} v{n}', { name: c.name, n: c.version }) : c.name)
  : c.name || (c.kind === 'video' ? t('Video {n}', { n: all.filter((x) => x.kind === 'video').indexOf(c) + 1 }) : t('Photo {n}', { n: all.filter((x) => x.kind === 'image').indexOf(c) + 1 }));

export function ScenePanel({ snapshot: s, dispatch, selection, frame, seek, undoIf, project, compact, modelInfo, modelFailed, assemblyV1 }: EditorPanelProps) {
  const t = useT(); const uid = useId(); const view = useContext(SceneViewContext); const brands = useContext(BrandContext);
  const [look, setLook] = useState<MediaTemplateSlug | ''>('');
  const [trOpen, setTrOpen] = useState(false);
  const [typed, setTyped] = useState<{ id: string; name: string } | null>(null);
  const sc = panelScene(s, selection, frame);
  if (!sc) return null;
  const id = (k: string) => `${uid}-${k}`;
  const run = (op: EditorOp) => dispatch(op);
  const update = (patch: Extract<EditorOp, { type: 'update-scene' }>['patch'], key?: string) => run({ type: 'update-scene', sceneId: sc.id, patch, ...(key ? { coalesceKey: key } : {}) });
  // 목록이 맞는 것만 내놓아 거절될 일이 없다 (없는 장면 · 다른 종류) — 그래도 거절되면 바꾸지 않는다
  const replace = (r: ReturnType<typeof setSceneSource>) => { if (r.ok) run({ type: 'replace', snapshot: r.snapshot }); };

  const secs = Number((sc.durationFrames / s.fps).toFixed(2)); // 0.75초 같은 짧은 컷(Detail Edit)은 둘째 자리까지
  const lengths = [...new Set([...EDITOR_CONFIG.lengthChoices.filter((n) => n >= SCENE_LIMITS.minSceneSeconds && n <= maxTotalSecondsFor(s.templateSlug)), secs])].sort((a, b) => a - b);
  const setBackground = (b: MediaBackground) => update({ environment: { ...sc.environment, background: b } });

  const length = (
    <NativeSelect id={id('len')} value={String(secs)} onChange={(e) => run({ type: 'set-scene-duration', sceneId: sc.id, durationFrames: secondsToFrames(Number(e.currentTarget.value), s.fps) })}>
      {lengths.map((n) => <option key={n} value={String(n)}>{t('{n} s', { n: Number.isInteger(n * 10) ? n.toFixed(1) : n.toFixed(2) })}</option>)}
    </NativeSelect>
  );
  const first = sortedScenes(s.scenes)[0]?.id === sc.id;
  const trLabel = first || sc.transition.type === 'cut' ? t(first ? 'None' : 'Cut') : `${t(TRANSITION_NAME[transitionChoiceOf(sc.transition)])} · ${t('{n} s', { n: Number((sc.transition.durationFrames / s.fps).toFixed(2)) })}`;
  // 조립 템플릿(조립 재설계 S2): 방식은 Make it yours · Motion의 조립 스타일로 고르니 옛 조립 방식(Directional · Layer · Wave …) 고르기는 이 템플릿에서 숨긴다 (옛 프로젝트의 패널은 그대로)
  const seqSection = hasSequenceSection(sc) && s.templateSlug !== ASM_SLUG ? <SequenceSection snapshot={s} scene={sc} dispatch={dispatch} seek={seek} {...(undoIf ? { undoIf } : {})} modelInfo={modelInfo ?? null} {...(modelFailed ? { modelFailed } : {})} compact={compact} assemblyV1={!!assemblyV1} /> : null;
  if (compact) return (
    <>
    <dl className="lf-mle-basics lf-mle-scn-basics" data-testid="panel-scene">
      <dt><label htmlFor={id('len')}>{t('Length')}</label></dt><dd>{length}</dd>
      <dt><label htmlFor={id('bg')}>{t('Background')}</label></dt>
      <dd><NativeSelect id={id('bg')} value={sc.environment.background} onChange={(e) => setBackground(e.currentTarget.value as MediaBackground)}>
        {SCENE_BACKGROUNDS.map((b) => <option key={b} value={b}>{t(BG_NAME[b])}</option>)}
      </NativeSelect></dd>
      <dt><label htmlFor={id('light')}>{t('Lighting')}</label></dt><dd><LightingSelect id={id('light')} scene={sc} update={update} /></dd>
      <dt id={id('tr-l')}>{t('Transition in')}</dt>
      <dd><Button id={id('tr')} size="lg" variant="secondary" aria-haspopup="dialog" aria-labelledby={`${id('tr-l')} ${id('tr')}`} onClick={() => setTrOpen(true)} data-testid="phone-transition">{trLabel}</Button></dd>
    </dl>
    {seqSection}
    {trOpen && <TransitionSheet snapshot={s} sceneId={sc.id} sceneLabel={`${sortedScenes(s.scenes).indexOf(sc) + 1}. ${sceneName(t, sc)}`} dispatch={dispatch} seek={seek} {...(undoIf ? { undoIf } : {})} onClose={() => setTrOpen(false)} />}
    </>
  );

  const choices = assetChoices(s, project.assets, project.model);
  const source = sceneSource(s, sc.id);
  const sourceValue = source?.assetId ?? '';
  const sourceItem = choices.find((c) => c.id === sourceValue);
  const current = templateLookOf(s, sc.id);
  const safeOn = view ? view.safeZone(sc.id) : false;
  return (
    <div className="lf-mle-scn-panel" data-testid="panel-scene">
      <section className="lf-mle-scn-sec" aria-labelledby={id('h-scene')}>
        <h3 id={id('h-scene')} className="lf-mle-scn-h">{t('Scene')}</h3>
        <Field label={t('Scene name')}>
          {/* 고치기 전에는 화면 언어의 장면 이름(목록과 같게), 고치는 동안에는 친 그대로 */}
          <Input value={typed?.id === sc.id ? typed.name : sceneName(t, sc)} maxLength={60}
            onChange={(e) => { const name = e.currentTarget.value; setTyped({ id: sc.id, name }); update({ name }, `scene-name:${sc.id}`); }} onBlur={() => setTyped(null)} />
        </Field>
      </section>

      <section className="lf-mle-scn-sec" aria-labelledby={id('h-time')}>
        <h3 id={id('h-time')} className="lf-mle-scn-h">{t('Timing')}</h3>
        <div className="lf-mle-scn-row"><label htmlFor={id('len')}>{t('Length')}</label>{length}</div>
        <div className="lf-mle-scn-row"><span>{t('Starts at')}</span><span className="lf-mle-scn-value">{clock(sc.startFrame, s.fps)}</span></div>
      </section>

      <section className="lf-mle-scn-sec" aria-labelledby={id('h-src')}>
        <h3 id={id('h-src')} className="lf-mle-scn-h">{t('Source')}</h3>
        {choices.length ? <>
          <div className="lf-mle-scn-row"><label htmlFor={id('src')}>{t('Shows')}</label>
            <NativeSelect id={id('src')} value={sourceValue} onChange={(e) => { const c = choices.find((x) => x.id === e.currentTarget.value); if (c) replace(setSceneSource(s, sc.id, { kind: c.kind, assetId: c.id })); }}>
              {!sourceItem && <option value={sourceValue}>{sourceValue ? t('A file that’s no longer here') : t('Nothing yet')}</option>}
              {choices.map((c) => <option key={c.id} value={c.id}>{choiceName(t, c, choices)}</option>)}
            </NativeSelect>
          </div>
          {sourceItem?.kind === 'model' && <p className="lf-caption lf-mle-scn-note">{sourceItem.version ? t('A read-only copy of v{n}. Your work isn’t changed.', { n: sourceItem.version }) : t('A read-only copy. Your work isn’t changed.')}</p>}
          {sourceItem?.kind === 'image' && sourceItem.url && <img className="lf-mle-scn-thumb" src={sourceItem.url} alt="" />}
          {sourceItem?.kind === 'video' && sourceItem.poster && <img className="lf-mle-scn-thumb" src={sourceItem.poster} alt="" />}
          {sc.kind === 'media' && sourceItem && sourceItem.kind !== 'model' && <MediaClipFields snapshot={s} scene={sc} video={sourceItem.kind === 'video'} durationS={sourceItem.durationS ?? null} dispatch={dispatch} />}
        </> : <p className="lf-caption lf-mle-scn-note">{t('This project has no 3D model or photos ready yet.')}</p>}
      </section>

      {seqSection}

      <section className="lf-mle-scn-sec" aria-labelledby={id('h-look')}>
        <h3 id={id('h-look')} className="lf-mle-scn-h">{t('Look')}</h3>
        <div className="lf-mle-scn-row lf-mle-scn-row--top"><span id={id('bg-l')}>{t('Background')}</span>
          <div className="lf-mle-scn-swatches" role="radiogroup" aria-labelledby={id('bg-l')}>
            {SCENE_BACKGROUNDS.map((b) => (
              <button key={b} type="button" role="radio" aria-checked={sc.environment.background === b} aria-label={t(BG_NAME[b])} title={t(BG_NAME[b])}
                className="lf-mle-scn-swatch" style={{ background: BACKGROUNDS[b].swatch }} onClick={() => setBackground(b)} />
            ))}
          </div>
        </div>
        <LightingRows id={id('light')} scene={sc} update={update} />
        {/* 스타일 (영상 연출 3.3): 프로젝트 전체의 것이라 여기서는 읽기만 — 바꾸기는 편집기의 Template 모드 */}
        <div className="lf-mle-scn-row"><span>{t.ctx('Style', 'video')}</span>
          <span className="lf-style-row__value"><span data-testid="scene-style">{t(findStyle(styleOf(s))?.name ?? 'None')}</span>
            <Link href={`/studio/media/projects/${project.id}/edit`}>{t('Change in Template mode')}</Link></span>
        </div>
        <div className="lf-mle-scn-row"><label htmlFor={id('look')}>{t('Template look')}</label>
          <span className="lf-mle-scn-pair">
            <NativeSelect id={id('look')} value={look || current || ''} onChange={(e) => setLook(e.currentTarget.value as MediaTemplateSlug)}>
              {!current && <option value="">{t('Your own')}</option>}
              {MEDIA_TEMPLATES.filter((x) => x.listed !== 'asm' || assemblyV1 || x.slug === current).map((x) => <option key={x.slug} value={x.slug}>{t(x.name)}</option>)}
            </NativeSelect>
            <Button size="sm" variant="secondary" disabled={!look || look === current}
              onClick={() => { if (look) { replace(applyTemplateLook(s, sc.id, look)); setLook(''); } }}>{t.ctx('Apply', 'look')}</Button>
          </span>
        </div>
        <p className="lf-caption lf-mle-scn-note">{t('Uses the template’s background, camera move and transition for this scene only. Text, music and other scenes stay.')}</p>
      </section>

      <section className="lf-mle-scn-sec" aria-labelledby={id('tr-h')}>
        <h3 id={id('tr-h')} className="lf-mle-scn-h">{t('Transition in')}</h3>
        <TransitionPicker snapshot={s} sceneId={sc.id} dispatch={dispatch} seek={seek} {...(undoIf ? { undoIf } : {})} />
      </section>

      {brands && (
        <section className="lf-mle-scn-sec" aria-labelledby={id('h-brand')}>
          <h3 id={id('h-brand')} className="lf-mle-scn-h">{t('Saved kit')}</h3>
          <BrandApply snapshot={s} run={(f) => { const r = f(s); if (r.ok) run({ type: 'replace', snapshot: r.snapshot }); return r; }} />
        </section>
      )}

      {view && (
        <section className="lf-mle-scn-sec" aria-labelledby={id('h-view')}>
          <h3 id={id('h-view')} className="lf-mle-scn-h">{t('View')}</h3>
          <Switch label={t('Show the safe zone in this scene')} checked={safeOn} disabled={!view.safeZoneOn} onChange={(e) => view.setSafeZone(sc.id, e.currentTarget.checked)} />
          <p className="lf-caption lf-mle-scn-note">{view.safeZoneOn ? t('Only changes the preview. It isn’t in the video.') : t('Turn on Safe zone above the preview first.')}</p>
        </section>
      )}
    </div>
  );
}
