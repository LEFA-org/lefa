// 편집기 Inspector "Scene" 탭 (D4 MLE01 오른쪽 · MLM03 휴대폰 카드): 고른 장면의 이름 · 길이(Timing) · 보이는 것(Source: 모델 · 사진) · 배경과 템플릿 모습(Look) · 들어오는 전환 · 이 장면의 안전영역.
// 바꾸는 것은 모두 dispatch(op) — 한 번이 되돌리기 한 단계, 자동 저장. 규칙(길이 · 전환 한도 · 자산)은 media-scene ops · media-editor-scene이 지킨다.
// compact(휴대폰 시트 · 카드): MLM03처럼 길이 · 배경 · 조명 · 전환, 44px 목표. 조명(ML-018)은 프리셋 · 밝기 · 방향 · 초기화 — 미리보기 · 내보내기가 같은 빛(media-scene lighting)으로 그린다
import { createContext, useContext, useId, useState } from 'react';
import { Button, Field, Input, NativeSelect, Switch } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { BACKGROUNDS, BG_NAME } from '@/lib/media/labels';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { applyTemplateLook, assetChoices, type AssetChoice, sceneSource, setSceneSource, templateLookOf, transitionChoices, transitionFor } from '@api/lib/media-editor-scene';
import {
  MEDIA_BACKGROUNDS, MEDIA_TEMPLATES, SCENE_LIMITS, TRANSITION_TYPES, secondsToFrames, sortedScenes,
  type MediaBackground, type MediaTemplateSlug, type ProjectSnapshot, type Scene, type TransitionType,
} from '@api/lib/media-scene';
import { clock } from './time';
import { MediaClipFields } from './MediaClipFields';
import { LightingRows, LightingSelect } from './LightingControls';
import type { EditorOp, EditorPanelProps, EditorSelection } from './panels';
import { BrandApply, BrandContext } from '@/components/media/BrandApply';
import Link from '@/components/Link';
import { findStyle, styleOf } from '@api/lib/media-scene/style';
import '@/styles/media-style.css';

export const TRANSITION_NAME: Record<TransitionType, string> = { cut: 'Cut', fade: 'Fade', 'cross-dissolve': 'Dissolve', slide: 'Slide', zoom: 'Zoom' };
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

export function ScenePanel({ snapshot: s, dispatch, selection, frame, project, compact }: EditorPanelProps) {
  const t = useT(); const uid = useId(); const view = useContext(SceneViewContext); const brands = useContext(BrandContext);
  const [look, setLook] = useState<MediaTemplateSlug | ''>('');
  const sc = panelScene(s, selection, frame);
  if (!sc) return null;
  const id = (k: string) => `${uid}-${k}`;
  const run = (op: EditorOp) => dispatch(op);
  const update = (patch: Extract<EditorOp, { type: 'update-scene' }>['patch'], key?: string) => run({ type: 'update-scene', sceneId: sc.id, patch, ...(key ? { coalesceKey: key } : {}) });
  // 목록이 맞는 것만 내놓아 거절될 일이 없다 (없는 장면 · 다른 종류) — 그래도 거절되면 바꾸지 않는다
  const replace = (r: ReturnType<typeof setSceneSource>) => { if (r.ok) run({ type: 'replace', snapshot: r.snapshot }); };

  const secs = Number((sc.durationFrames / s.fps).toFixed(1));
  const lengths = [...new Set([...EDITOR_CONFIG.lengthChoices.filter((n) => n >= SCENE_LIMITS.minSceneSeconds && n <= SCENE_LIMITS.maxTotalSeconds), secs])].sort((a, b) => a - b);
  const setTransition = (type: TransitionType, seconds?: number) => { const tr = transitionFor(s, sc.id, type, seconds); if (tr) update({ transition: tr }); };
  const setBackground = (b: MediaBackground) => update({ environment: { ...sc.environment, background: b } });

  const length = (
    <NativeSelect id={id('len')} value={String(secs)} onChange={(e) => run({ type: 'set-scene-duration', sceneId: sc.id, durationFrames: secondsToFrames(Number(e.currentTarget.value), s.fps) })}>
      {lengths.map((n) => <option key={n} value={String(n)}>{t('{n} s', { n: n.toFixed(1) })}</option>)}
    </NativeSelect>
  );
  const transitionType = (
    <NativeSelect id={id('tr')} value={sc.transition.type} onChange={(e) => setTransition(e.currentTarget.value as TransitionType)}>
      {TRANSITION_TYPES.map((k) => <option key={k} value={k}>{t(TRANSITION_NAME[k])}</option>)}
    </NativeSelect>
  );

  if (compact) return (
    <dl className="lf-mle-basics lf-mle-scn-basics" data-testid="panel-scene">
      <dt><label htmlFor={id('len')}>{t('Length')}</label></dt><dd>{length}</dd>
      <dt><label htmlFor={id('bg')}>{t('Background')}</label></dt>
      <dd><NativeSelect id={id('bg')} value={sc.environment.background} onChange={(e) => setBackground(e.currentTarget.value as MediaBackground)}>
        {SCENE_BACKGROUNDS.map((b) => <option key={b} value={b}>{t(BG_NAME[b])}</option>)}
      </NativeSelect></dd>
      <dt><label htmlFor={id('light')}>{t('Lighting')}</label></dt><dd><LightingSelect id={id('light')} scene={sc} update={update} /></dd>
      <dt><label htmlFor={id('tr')}>{t('Transition in')}</label></dt><dd>{transitionType}</dd>
    </dl>
  );

  const choices = assetChoices(s, project.assets, project.model);
  const source = sceneSource(s, sc.id);
  const sourceValue = source?.assetId ?? '';
  const sourceItem = choices.find((c) => c.id === sourceValue);
  const durations = transitionChoices(s, sc.id);
  const current = templateLookOf(s, sc.id);
  const safeOn = view ? view.safeZone(sc.id) : false;
  return (
    <div className="lf-mle-scn-panel" data-testid="panel-scene">
      <section className="lf-mle-scn-sec" aria-labelledby={id('h-scene')}>
        <h3 id={id('h-scene')} className="lf-mle-scn-h">{t('Scene')}</h3>
        <Field label={t('Scene name')}>
          <Input value={sc.name} maxLength={60} onChange={(e) => update({ name: e.currentTarget.value }, `scene-name:${sc.id}`)} />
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
            <Link href={`/studio/media/projects/${project.id}/edit`}>{t('Change in Quick Create')}</Link></span>
        </div>
        <div className="lf-mle-scn-row"><label htmlFor={id('look')}>{t('Template look')}</label>
          <span className="lf-mle-scn-pair">
            <NativeSelect id={id('look')} value={look || current || ''} onChange={(e) => setLook(e.currentTarget.value as MediaTemplateSlug)}>
              {!current && <option value="">{t('Your own')}</option>}
              {MEDIA_TEMPLATES.map((x) => <option key={x.slug} value={x.slug}>{t(x.name)}</option>)}
            </NativeSelect>
            <Button size="sm" variant="secondary" disabled={!look || look === current}
              onClick={() => { if (look) { replace(applyTemplateLook(s, sc.id, look)); setLook(''); } }}>{t.ctx('Apply', 'look')}</Button>
          </span>
        </div>
        <p className="lf-caption lf-mle-scn-note">{t('Uses the template’s background, camera move and transition for this scene only. Text, music and other scenes stay.')}</p>
      </section>

      <section className="lf-mle-scn-sec" aria-labelledby={id('h-tr')}>
        <h3 id={id('h-tr')} className="lf-mle-scn-h">{t('Transition in')}</h3>
        <div className="lf-mle-scn-row"><label htmlFor={id('tr')}>{t('Type')}</label>{transitionType}</div>
        {sc.transition.type !== 'cut' && (
          <div className="lf-mle-scn-row"><label htmlFor={id('trd')}>{t('Duration')}</label>
            <NativeSelect id={id('trd')} value={String(Number((sc.transition.durationFrames / s.fps).toFixed(2)))} onChange={(e) => setTransition(sc.transition.type, Number(e.currentTarget.value))}>
              {durations.map((n) => <option key={n} value={String(n)}>{t('{n} s', { n })}</option>)}
            </NativeSelect>
          </div>
        )}
      </section>

      {brands && (
        <section className="lf-mle-scn-sec" aria-labelledby={id('h-brand')}>
          <h3 id={id('h-brand')} className="lf-mle-scn-h">{t('Brand')}</h3>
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
