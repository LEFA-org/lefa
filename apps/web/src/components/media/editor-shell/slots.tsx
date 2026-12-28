// 편집기 껍데기의 자리들 (D5 ED00 배치). 다음 단계는 자리 안의 내용만 바꾼다 — 자리의 이름 · props(SlotProps)는 그대로 둔다.
// Template: 왼쪽 TemplateGallery(320) · 오른쪽 MakeItYours(360) · 가운데 아래 SceneStrip.  Fine-tune: 왼쪽 SceneList(320) · 오른쪽 Inspector(360) · 가운데 아래 FineTuneTimeline.
// 지금 내용: Template 쪽은 예전 Quick Create의 왼쪽 · 오른쪽 칸, Fine-tune 쪽은 예전 편집기의 레일 + 서랍 · Inspector · 타임라인 (예전에 할 수 있던 것은 모두 남긴다)
import { Box, Image as ImageIcon, Plus, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Tab, TabList, TabPanel, Tabs } from 'ultima-ds';
import { beatsByAsset } from '@/components/media/editor/BeatMarkers';
import { EditorPanel } from '@/components/media/editor/EditorPanel';
import { ElementsDrawer } from '@/components/media/editor/ElementsDrawer';
import { PANEL_LABEL, PANEL_TABS, type PanelTab } from '@/components/media/editor/panels';
import { EditorRail, EffectsDrawer, MediaDrawer, TemplatesDrawer } from '@/components/media/editor/Rail';
import { clock, seconds } from '@/components/media/editor/time';
import { Timeline } from '@/components/media/editor/Timeline';
import { setGainSelection } from '@/components/media/editor/gain-selection';
import { StylePicker } from '@/components/media/StylePicker';
import { BACKGROUNDS } from '@/lib/media/labels';
import { textFormatter } from '@/lib/media/text-format';
import { renderSceneThumb } from '@/lib/media/thumbs';
import { aspectRatio, detailSlots } from '@api/lib/media-scene';
import { clipBeatFrames } from '@api/lib/media-scene/beats';
import { SHELL_CONFIG } from './config';
import { TemplateGalleryContent } from './gallery';
import { PhotoStrip } from './photo-parts';
import { Backgrounds, Content, Front, LengthPicker, MusicPicker, StoryboardPart, TextFields, hasModelScene } from './template-parts';
import type { Shell } from './useShell';
import { sceneName } from '@/lib/media/scene-name';

/** 모든 자리가 받는 것: 껍데기의 상태 하나 (스냅샷 · 이력 · 저장 · 재생 헤드 · 고른 것 · 보기 설정) */
export type SlotProps = { sh: Shell };

/* ── Template 모드 */

/** 왼쪽 320: 템플릿 갤러리 (D5 ED01 — 사람의 모델로 그린 카드 8장 · ED04 변환 중 · ED11b 바로 적용) */
export function TemplateGallery({ sh }: SlotProps) {
  const { t, s, p } = sh;
  const converting = p.model?.state === 'converting';
  return (
    <aside className="lf-ed5-col lf-ed5-col--left lf-mq-side" aria-label={t('Templates')}>
      <div className="lf-c5-head">
        <h2 className="lf-mq-h">{t('Templates')}</h2>
        <span className="lf-caption">{converting ? t('Your model is still converting. You can pick a template now.') : p.model ? t('Shown with your model. Pick one to start.') : t('Shown with your photos. Pick one to start.')}</span>
      </div>
      <TemplateGalleryContent sh={sh} />
    </aside>
  );
}

/** 오른쪽 360: "Make it yours" (2단계: Words · Look · Sound · Format · Details 다섯 묶음). 맨 아래 Fine-tune으로 — 내용은 makeit.tsx */
export { MakeItYours } from './makeit';

/**
 * 장면 그림: 내보내기와 같은 그리기(thumbs renderSceneThumb — evaluate() + paintFrame)로 장면의 한 프레임(Template 장면 줄은 가운데, Fine-tune 장면 목록은 첫 프레임)을 작게. 스냅샷이 바뀌면 잠깐 기다렸다가 다시 — 그리는 동안은 지난 그림.
 * 모델 뷰어는 갤러리 카드와 같은 화면 밖 뷰어 하나 (바꿀 때마다 모델을 다시 불러오지 않는다), 같은 장면 · 같은 글자는 캐시에서 바로
 */
function useSceneThumbs(sh: Shell, on: boolean, first = false): Record<string, string> {
  const { s, files, t } = sh;
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!on) return;
    const models = s.scenes.filter((sc) => sc.kind === 'model' && sc.assetRefs[0] && files[sc.assetRefs[0]]?.revisionId);
    if (!models.length) return;
    let gone = false;
    const tm = setTimeout(() => {
      void (async () => {
        const width = SHELL_CONFIG.sceneThumb.width;
        const size = { width, height: Math.max(1, Math.round(width / aspectRatio(s.aspect))) };
        const assets = Object.entries(files).map(([id, f]) => ({ id, kind: f.kind, url: f.url, revisionId: f.revisionId }));
        const format = textFormatter(t);
        const out: Record<string, string> = {};
        for (const sc of models) {
          if (gone) return;
          try { out[sc.id] = await renderSceneThumb(s, sc.id, size, { assets, format, text: true, locale: t.locale, ...(first ? { frame: sc.startFrame } : {}) }); } catch { /* 그리지 못하면 자리 표시 그대로 (WebGL 없음 · 멈춤) */ }
        }
        if (!gone) setThumbs(out);
      })();
    }, SHELL_CONFIG.sceneThumb.delayMs);
    return () => { clearTimeout(tm); gone = true; };
  }, [s, files, on, t.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return thumbs;
}
/** 장면 그림 주소: 사진 · 영상 장면은 그 파일(영상은 poster), 3D 장면은 그린 그림 */
function sceneStill(sc: Shell['scenes'][number], files: Shell['files'], thumbs: Record<string, string>): string | null {
  const f = sc.kind === 'media' ? files[sc.assetRefs[0] ?? ''] : undefined;
  return sc.kind === 'media' ? (f?.kind === 'video' ? f.poster ?? null : f?.url ?? null) : thumbs[sc.id] ?? null;
}

/** 가운데 아래: 장면 줄 하나 (장면마다 그림 · 이름 · 길이, 누르면 그 장면으로). Tab은 한 번 — 안에서는 ←/→ */
export function SceneStrip({ sh }: SlotProps) {
  const { t, s, scenes, play, files, ed } = sh;
  const thumbs = useSceneThumbs(sh, true);
  const at = scenes.findIndex((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames);
  const list = useRef<HTMLOListElement>(null);
  const go = (i: number) => { const sc = scenes[i]; if (!sc) return; play.seek(sc.startFrame); ed.select({ kind: 'scene', id: sc.id }); };
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const i = Math.max(0, Math.min(scenes.length - 1, at + d)); go(i);
    list.current?.querySelectorAll<HTMLButtonElement>('button')[i]?.focus();
  };
  return (
    <>
    <PhotoStrip />
    <ol className="lf-ed5-strip" aria-label={t('Scenes')} ref={list} onKeyDown={onKey} data-testid="scene-strip">
      {scenes.map((sc, i) => {
        const url = sceneStill(sc, files, thumbs);
        return (
          <li key={sc.id}>
            <button type="button" className="lf-ed5-strip__item" aria-current={i === at ? 'step' : undefined} tabIndex={i === Math.max(0, at) ? 0 : -1} onClick={() => go(i)} data-testid="strip-scene">
              <span className="lf-ed5-strip__thumb" style={{ background: BACKGROUNDS[sc.environment.background].swatch }} data-ready={url ? '' : undefined} aria-hidden>
                {url ? <img src={url} alt="" /> : sc.kind === 'model' ? <Box size={16} /> : <ImageIcon size={16} />}
              </span>
              <span className="lf-ed5-strip__name"><span className="lf-clamp1">{i + 1} {sceneName(t, sc)}</span><span className="lf-ed5-strip__len">{t('{n} s', { n: seconds(sc.durationFrames, s.fps) })}</span></span>
            </button>
          </li>
        );
      })}
    </ol>
    </>
  );
}

/* ── Fine-tune 모드 */

/** 장면 목록 섬네일의 긴 변 (CSS px) */
const SCENE_THUMB_PX = 96;

/** 왼쪽 320: 장면 목록 (2단계: 끌기 + "…" 메뉴). 지금은 예전 편집기의 레일 + 서랍 (Templates · Media · Scenes · Elements · Effects) */
export function SceneList({ sh }: SlotProps) {
  const { t, s, p, ed, scenes, current, drawer, setDrawer, setTab, setSwitchTo, panelProps, panelDispatch, sceneLabel, report } = sh;
  const media = <MediaDrawer snapshot={s} project={panelProps.project} sceneId={current.id} sceneLabel={sceneLabel} dispatch={panelDispatch} flush={ed.flush} />;
  // 장면 섬네일: 첫 프레임을 영상 비율 그대로 (긴 변 SCENE_THUMB_PX)
  const thumbs = useSceneThumbs(sh, drawer === 'scenes', true);
  const ratio = aspectRatio(s.aspect);
  const box = ratio < 1 ? { width: Math.round(SCENE_THUMB_PX * ratio), height: SCENE_THUMB_PX } : { width: SCENE_THUMB_PX, height: Math.round(SCENE_THUMB_PX / ratio) };
  return (
    <div className="lf-ed5-col lf-ed5-col--left lf-ed5-rail">
      <EditorRail drawer={drawer} onDrawer={setDrawer} onTab={setTab} />
      {drawer === 'templates' && <aside className="lf-mle-side" aria-label={t('Templates')}><TemplatesDrawer snapshot={s} hasBuildSteps={!!p.model?.steps} v3={!!sh.d.templatesV3} asm={!!sh.d.assemblyV1} onPick={setSwitchTo} /></aside>}
      {drawer === 'media' && <aside className="lf-mle-side" aria-label={t('Media')}>{media}</aside>}
      {drawer === 'elements' && <aside className="lf-mle-side" aria-label={t('Elements')}><ElementsDrawer snapshot={s} project={panelProps.project} dispatch={panelDispatch} select={ed.select} selection={ed.selection} sceneId={current.id} aspect={sh.view} /></aside>}
      {drawer === 'effects' && <aside className="lf-mle-side" aria-label={t('Effects')}><EffectsDrawer snapshot={s} dispatch={panelDispatch} /></aside>}
      {drawer === 'scenes' && <aside className="lf-mle-side" aria-labelledby="ed-scenes">
        <h2 id="ed-scenes" className="lf-mle-h2">{t('Scenes')}</h2>
        <ol className="lf-mle-scenes">
          {scenes.map((sc, i) => (
            <li key={sc.id}>
              <button type="button" className="lf-mle-scene" aria-pressed={sc.id === current.id} onClick={() => ed.select({ kind: 'scene', id: sc.id })} data-testid="side-scene">
                <span className="lf-mle-scene__thumb" style={{ background: BACKGROUNDS[sc.environment.background].swatch, ...box }} data-ready={sceneStill(sc, sh.files, thumbs) ? '' : undefined} aria-hidden>
                  {sceneStill(sc, sh.files, thumbs) && <img src={sceneStill(sc, sh.files, thumbs)!} alt="" />}
                </span>
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
                  <b className="lf-clamp1">{i + 1}. {sceneName(t, sc)}</b>
                  <span className="lf-caption">{clock(sc.durationFrames, s.fps)} · {sc.kind === 'model' ? t('3D') : s.assets.find((a) => a.id === sc.assetRefs[0])?.kind === 'video' ? t('Video') : t('Photo')}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} onClick={() => report(ed.dispatch({ type: 'add-scene', after: current.id }))}>{t('Add scene')}</Button>
      </aside>}
    </div>
  );
}

/** 오른쪽 360: Inspector (2단계: Scene · Camera · Model · Text 네 탭, 아무것도 고르지 않으면 Project). 지금은 예전 편집기의 다섯 탭 */
export function Inspector({ sh }: SlotProps) {
  const { t, s, current, sceneLabel, tab, setTab, panelProps } = sh;
  return (
    <aside className="lf-ed5-col lf-ed5-col--right lf-mle-inspector" aria-labelledby="ed-insp">
      <div className="lf-stack" style={{ gap: 2 }}>
        <h2 id="ed-insp" className="lf-mle-h2">{sceneLabel}</h2>
        <span className="lf-caption">{clock(current.startFrame, s.fps)} – {clock(current.startFrame + current.durationFrames, s.fps)} · {t('{n} s', { n: seconds(current.durationFrames, s.fps) })}</span>
      </div>
      <Tabs value={tab} defaultValue="scene" onValueChange={(v) => setTab(v as PanelTab)}>
        <TabList aria-label={t('Settings')}>{PANEL_TABS.map((k) => <Tab key={k} value={k}>{t(PANEL_LABEL[k])}</Tab>)}</TabList>
        {PANEL_TABS.map((k) => <TabPanel key={k} value={k}><EditorPanel tab={k} {...panelProps} compact={false} /></TabPanel>)}
      </Tabs>
    </aside>
  );
}

/** 가운데 아래: 타임라인 (2단계: 다섯 줄 이하의 새 타임라인). 지금은 예전 타임라인 그대로 — 확대는 껍데기가 가진다 */
export function FineTuneTimeline({ sh }: SlotProps) {
  const { s, p, ed, play, report, bounds, pps, setPps, tl } = sh;
  // 고른 볼륨 점은 프로젝트를 바꾸면 남지 않는다 (gain-selection은 모듈에 하나)
  useEffect(() => { setGainSelection(null); }, [p.id]);
  return <Timeline snapshot={s} frame={play.frame} seek={play.seek} selection={ed.selection} select={ed.select} dispatch={ed.dispatch} report={report} modelBounds={bounds}
    beatMarks={clipBeatFrames(s, beatsByAsset(p.assets))} assets={p.assets} zoomState={{ pps, setPps }} tl={tl} undo={ed.undo} />;
}
