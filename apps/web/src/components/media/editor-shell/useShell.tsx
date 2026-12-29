// Media Lab v2 편집기 껍데기의 상태 하나 (D5): Template · Fine-tune 두 모드가 같은 것을 쓴다 — 모드를 바꿔도 고른 것 · 재생 헤드 · 확대 · 저장 안 된 편집이 그대로.
// - 장면 그래프 · 되돌리기 이력 · 자동 저장(다시 하기 · 충돌) · revision: useEditor 하나. Fine-tune의 패널은 dispatch(EditorOp), Template의 편집은 apply((x) => OpResult) — 같은 이력
// - 재생 헤드: 처음에는 영상의 처음 — 작품 이름이 첫 장면에서 나오면 글자가 다 보이는 프레임, 아니면 0 (openFrameOf)
// - 모드는 주소의 ?mode=fine (없으면 Template). 바꾸면 주소만 바꾼다 (다시 읽지 않는다 — 라우트의 shouldRevalidate). 프로젝트에 마지막 모드를 기억한다 (개요의 먼저 보일 단추)
// - 내보내기: exportPanelHref가 이 편집기(?export=1)를 가리키면 패널을 띄우고, 아니면 그 화면으로 — 어느 쪽이든 먼저 저장한다
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { useToast } from 'ultima-ds';
import { renameMediaProject, setMediaProjectMode } from '@/actions/media-projects';
import { dismissHint } from '@/actions/settings';
import { exportPanelHref } from '@/components/media/export/ExportPanel';
import type { EditorOp, EditorPanelProps, OpOutcome, PanelTab } from '@/components/media/editor/panels';
import { PANEL_TAB_EVENT } from '@/components/media/editor/text-part-bus';
import type { RailDrawer } from '@/components/media/editor/Rail';
import { useEditor } from '@/components/media/editor/useEditor';
import { useTimelineUi } from '@/components/media/editor/timeline-actions';
import type { PreviewHandle, QuickFile } from '@/components/media/quick/QuickPreview';
import type { CameraEditTarget } from '@/components/media/quick/CameraView';
import { useCameraTip } from '@/components/media/quick/camera-tip';
import { useStylePick } from '@/components/media/StylePicker';
import type { Loaded } from '@/lib/api';
import { sendMediaEvent } from '@/lib/events';
import { sceneName } from '@/lib/media/scene-name';
import { loadModelData } from '@/lib/media/model';
import { usePhone } from '@/lib/media/use-phone';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import { previewTemplateSwitch, revealFrame, setAspect } from '@api/lib/media-quick';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import { cameraEndsScene, type CameraPose,
  SCENE_LIMITS, STILL_FRAME, stillNormalize, pickedTextId, selectedTextClip, textPick, addPhotoAssets, projectPhotoIds, techniqueOf, beforeAfterOf, findTemplate, isCarouselAspect, isPhotoTemplate, modelFacts, modelInfoOf, needsReapplyAfterConversion, resolveTemplateSlug, openFrameOf, sortedScenes,
  type Bounds, type Clip, type MediaAspect, type MediaTemplateSlug, type ModelInfo, type OpError, type OpResult, type ProjectSnapshot, type Track,
} from '@api/lib/media-scene';
import { findStyle, previewTemplateSwitchStyled, suggestStyle } from '@api/lib/media-scene/style';
import { ASM_SLUG } from '@api/lib/media-assembly-config';
import { maxTotalSecondsFor } from '@api/lib/media-length-config';
import { asmGroupsOf } from '@api/lib/media-scene/assembly';
import { setAsmGroups } from '@api/lib/media-scene/assembly-speed';
import type { AssemblyGroup } from '@api/lib/media-scene/assembly-sequence';
import type { load } from '@api/loaders/studio-media-project-edit';
import { SHELL_CONFIG } from './config';

export type ShellData = Loaded<typeof load>;
export type EditorMode = 'template' | 'fine';

/** Fine-tune 편집이 거절된 이유 (예전 편집기 문구) */
const REASON: Record<OpError, string> = {
  'not-found': 'That item is gone. It may have been undone.',
  locked: 'That item is locked.',
  overlap: 'That would overlap another clip on the same track.',
  'too-short': 'Scenes are at least {min} s long.',
  'too-long': 'Videos are at most {max} s long, with up to {scenes} scenes.',
  'out-of-range': 'That doesn’t fit there.',
  'clips-past-end': 'Some text or music would end up past the end of the video. Move or shorten it first.',
  'last-scene': 'A video needs at least one scene.',
  'marker-limit': 'You’ve reached the limit of {markers} markers. Delete one to add another.',
  'no-room': 'There’s no room for another track of this kind. Delete a clip or a track first.',
  'asset-gone': 'That file is gone.',
};
/** Template 편집이 거절된 이유 (예전 Quick Create 문구) */
const OP_ERROR: Record<OpError, string> = {
  'not-found': 'That part of the video is gone. Reload the page.', locked: 'That part is locked in the Advanced editor.', overlap: 'That would overlap something else in the video.',
  'too-short': 'That’s too short for the scenes in this video.', 'too-long': 'Videos can be up to {max} seconds.', 'out-of-range': 'That doesn’t fit in this video.',
  'clips-past-end': 'Some text or music would fall off the end. Make it shorter in the Advanced editor first.', 'last-scene': 'A video needs at least one scene.',
  'marker-limit': 'That doesn’t fit in this video.', 'no-room': 'That doesn’t fit in this video.', 'asset-gone': 'That file is gone.',
};
export const reasonText = (t: T, r: OpError, slug?: string | null) => t(REASON[r], { min: SCENE_LIMITS.minSceneSeconds, max: maxTotalSecondsFor(slug ?? null), scenes: SCENE_LIMITS.maxScenes, markers: SCENE_LIMITS.maxMarkers });

/** 재생: 프레임은 정수, 시계로 맞춘다 (느린 기기에서도 길이가 같다). 끝에서 멈춘다 */
function usePlayback(total: number, fps: number, initial: number) {
  const [frame, setFrame] = useState(() => Math.max(0, Math.min(total - 1, initial)));
  const [playing, setPlaying] = useState(false);
  const fr = useRef(frame); fr.current = frame;
  useEffect(() => { if (frame > total - 1) setFrame(Math.max(0, total - 1)); }, [total, frame]);
  useEffect(() => {
    if (!playing) return;
    const from = fr.current >= total - 1 ? 0 : fr.current; const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const f = from + Math.floor(((now - t0) / 1000) * fps);
      if (f >= total - 1) { setFrame(total - 1); setPlaying(false); return; }
      setFrame(f); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, fps]);
  const seek = useCallback((f: number) => { setPlaying(false); setFrame(Math.max(0, Math.min(total - 1, Math.round(f)))); }, [total]);
  return { frame, playing, toggle: () => setPlaying((p) => !p), setPlaying, seek, pause: () => setPlaying(false) };
}

/** 이미지: 재생 헤드는 STILL_FRAME에 서 있고 움직이지 않는다 (미리보기와 내보내기가 같은 프레임을 그린다) */
const noop = () => undefined;
const STILL_PLAY = { frame: STILL_FRAME, playing: false, toggle: noop, setPlaying: noop, seek: noop, pause: noop };

export function useShell(d: ShellData) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const p = d.project;
  const [params, setParams] = useSearchParams();
  // 이미지 프로젝트(이미지 모드): 늘 Template 화면, 재생 위치는 STILL_FRAME에 고정 — ?mode=fine 주소도 같다
  const image = p.kind === 'image';
  const mode: EditorMode = !image && params.get('mode') === 'fine' ? 'fine' : 'template';
  /** 주소의 몇 값만 바꾼다 (다시 읽지 않는다 — 라우트의 shouldRevalidate) */
  const patchParams = useCallback((f: (q: URLSearchParams) => void) => setParams((prev) => { const q = new URLSearchParams(prev); f(q); return q; }, { replace: true, preventScrollReset: true }), [setParams]);
  const setMode = useCallback((m: EditorMode) => patchParams((q) => { if (m === 'fine') q.set('mode', 'fine'); else q.delete('mode'); }), [patchParams]);

  const ed = useEditor({ projectId: p.id, snapshot: d.snapshot, revision: d.revision, copySuffix: t(' (copy)'), savedAt: p.updatedAt, ...(image ? { normalize: stillNormalize } : {}),
    onCopied: (id) => { toast({ title: t('Your changes were saved as a copy'), tone: 'success' }); router.push(`/studio/media/projects/${id}/edit${modeRef.current === 'fine' ? '?mode=fine' : ''}`); } });
  const modeRef = useRef(mode); modeRef.current = mode;
  const s = ed.snapshot;
  const playRaw = usePlayback(s.durationFrames, s.fps, useMemo(() => openFrameOf(d.snapshot), [d.snapshot]));
  const play: typeof playRaw = image ? STILL_PLAY : playRaw;
  useEffect(() => { if (play.playing) sendMediaEvent('preview_played', { project: p.id }); }, [play.playing, p.id]); // 퍼널: 미리보기 재생
  const phone = usePhone();

  // 이 모드로 열었다 — 다음에 개요에서 이 모드가 먼저 (revision을 올리지 않는다)
  const lastMode = useRef(p.mode);
  useEffect(() => {
    if (image) return;
    const want = mode === 'fine' ? 'advanced' : 'quick';
    if (lastMode.current !== want) { lastMode.current = want; void setMediaProjectMode(p.id, want); }
  }, [mode, p.id]);

  // 보기 설정 (저장하지 않는다): 안전영역 · 격자 · 장면마다 끈 안전영역 · Fine-tune에서 보며 고치는 비율(없으면 프로젝트 비율) · 타임라인 확대
  const [safeAll, setSafe] = useState(true); const [grid, setGrid] = useState(false);
  const [safeOff, setSafeOff] = useState<ReadonlySet<string>>(new Set());
  const [viewPick, setViewPick] = useState<MediaAspect | null>(null);
  const view = mode === 'fine' && viewPick ? viewPick : s.aspect;
  const setView = (a: MediaAspect) => setViewPick(a === s.aspect ? null : a);
  const [pps, setPps] = useState<number>(EDITOR_CONFIG.zoom.initial);
  /** 타임라인의 스냅 · 복사해 둔 클립 · 도움말 · 마커 목록 (슬라이스 A — 모드를 바꿔도 남고, 타임라인과 키보드가 같이 쓴다) */
  const tl = useTimelineUi();

  // 불러온 모델 상자 · 정보 (디렉터 템플릿의 디테일 · 크기 글자 · 카메라 키프레임)
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [modelInfo, setModelInfo] = useState<ModelInfo | null>(null);
  /** 미리보기가 모델을 불러오지 못했다 (그때만 기다리던 템플릿을 알리고 버린다) */
  const [modelFailed, setModelFailed] = useState(false);
  const onModel = useCallback((b: Bounds | null, i?: ModelInfo | null) => { setBounds(b); setModelInfo(i ?? null); if (i) setModelFailed(false); }, []);
  const onModelFailed = useCallback(() => setModelFailed(true), []);
  const infoRef = useRef(modelInfo); infoRef.current = modelInfo;
  const modelFailedRef = useRef(modelFailed); modelFailedRef.current = modelFailed;
  const facts = useMemo(() => modelFacts(modelInfo), [modelInfo]);

  const frameRef = useRef(play.frame); frameRef.current = play.frame;
  const seekRef = useRef(play.seek); seekRef.current = play.seek;
  const boundsRef = useRef(bounds); boundsRef.current = bounds;
  /** Fine-tune 패널 · 레일: 거절되면 이유를 알린다 */
  const report = useCallback((r: OpOutcome) => { if (!r.ok) toast({ title: reasonText(t, r.reason, sRef.current.templateSlug), tone: 'info' }); }, [t, toast]);
  /**
   * Template 편집 하나 — 안 되면 이유를 알린다. show = 고친 글자를 가리키는 조건: 재생 헤드가 그 글자의 구간 밖이면 보이는 프레임으로 옮긴다
   * (evaluate는 글자 클립의 시간 안에서만 그려서, 구간 밖에서 고치면 미리보기에 아무 일도 없어 보인다)
   */
  /** 고친 스냅샷에서 show에 맞는 글자가 재생 헤드 구간 밖이면 그 글자가 보이는 프레임으로 (이미 보이면 그대로) */
  const reveal = useCallback((snap: ProjectSnapshot, show: (c: Clip, t: Track) => boolean) => {
    const at = revealFrame(snap, show, frameRef.current, boundsRef.current);
    if (at !== null) seekRef.current(at);
  }, []);
  const edit = useCallback((op: (x: ProjectSnapshot) => OpResult, key?: string, show?: (c: Clip, t: Track) => boolean) => {
    const r = ed.apply(op, key);
    if (!r.ok) { toast({ title: t(OP_ERROR[r.reason], { max: maxTotalSecondsFor(sRef.current.templateSlug) }), tone: 'danger' }); return; }
    if (show) reveal(r.snapshot, show);
  }, [ed, t, toast, reveal]);

  /** 미리보기에서 끝 글의 "고치기"를 눌렀다 (템플릿 통합 C · TPL04): Words를 펼치고(폰은 Words 시트) 끝 글 칸에 포커스 — 칸이 포커스하면 내린다 */
  const [closingAsk, setClosingAsk] = useState(false);

  /** Template 부분이 미리보기를 옮길 때 (예전 Quick 미리보기의 seek · pause) */
  const preview = useRef<PreviewHandle>(null) as RefObject<PreviewHandle | null>;
  preview.current = { seek: play.seek, pause: play.pause };

  // 지운 템플릿으로 만든 옛 프로젝트의 안내 (템플릿 통합 A · 설계 TPL06): 로더가 닫지 않은 사람에게만 준다. 닫으면 다시 보이지 않는다 (users.dismissed_hints)
  const [moved, setMoved] = useState(d.moved);
  const dismissMoved = () => { setMoved(null); void dismissHint('media_template_moved'); };

  // 이름
  const [title, setTitle] = useState(p.title); const [renaming, setRenaming] = useState(false);
  // 이름 바꾸기: 저장을 끝낸 뒤 그 revision으로 → 돌아온 revision으로 기준을 옮긴다 (다음 자동 저장이 충돌하지 않는다)
  const rename = async (name: string) => {
    if (!(await ed.flush())) { toast({ title: t('Save your changes first, then rename.'), tone: 'info' }); return false; }
    const r = await renameMediaProject(p.id, name, ed.revisionNow());
    if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return false; }
    ed.rebase(r.revision); setTitle(name);
    return true;
  };

  // 템플릿 바꾸기 (결정 1): 확인창 없이 바로 적용하고 템플릿 이름만 말하는 되돌리기 토스트 (템플릿 통합 S0 · 설계 TPL01 — 남은 것 · 바뀐 것 요약은 뺐다). 레일 · 폰 시트의 setSwitchTo도 같은 길 (옛 ChangeTemplate 확인창은 없앴다 — "프로젝트 복제"는 개요 화면에 있다)
  const applySwitch = (next: ProjectSnapshot) => {
    ed.dispatch({ type: 'replace', snapshot: next });
    const first = sortedScenes(next.scenes)[0]; if (first) ed.select({ kind: 'scene', id: first.id });
    play.seek(0);
    const tpl = findTemplate(next.templateSlug ?? '');
    toast({ title: tpl ? t('Template changed to {name}', { name: t(tpl.name) }) : t('Started again from one plain scene'), tone: 'success',
      duration: SHELL_CONFIG.switchToastMs, action: { label: t('Undo'), onClick: () => ed.undo() } });
  };
  // 모델 정보(부품 · 단계 · 서브모델)가 아직 없으면 템플릿을 만들지 않고 기다린다 — 모델 없이 만들면 Assembly Preview가 단계 없음으로 보여
  // 다른 템플릿(Hero Reveal)이 되어 버린다. 고른 템플릿은 카드에 "불러오는 중"으로 두고, 모델이 준비되면 그 템플릿 그대로 적용한다
  const sRef = useRef(s); sRef.current = s; // 토스트의 Apply template again처럼 나중에 불리는 곳도 그때의 스냅샷으로
  const [pending, setPending] = useState<MediaTemplateSlug | null>(null);
  /** Technique Tutorial · Photo carousel을 사진이 단계 한도보다 많은 프로젝트에서 고를 때: 단계로 쓸 사진을 먼저 고른다 (P3) */
  const [stepChoice, setStepChoice] = useState<'technique-tutorial' | 'photo-carousel' | null>(null);
  // 모델 정보가 오는 곳: 미리보기가 불러오는 모델 (Template = 장면이 쓰는 첫 모델 — QuickPreview, Fine-tune = 프로젝트 모델 — Preview).
  // 프로젝트에 준비된 모델이 있는데 미리보기가 불러오지 않으면 (모델 장면이 없는 프로젝트 — 사진 장면만 + 모델 자산) 정보만 따로 읽는다 (GLB · 뷰어 없이)
  const projectRev = p.model?.state === 'ready' ? p.model.revisionId ?? null : null;
  const sceneModel = sortedScenes(s.scenes).find((x) => x.kind === 'model' && x.assetRefs[0])?.assetRefs[0];
  const previewRev = mode === 'fine' ? projectRev : sceneModel ? (d.files as Record<string, QuickFile>)[sceneModel]?.revisionId ?? null : null;
  useEffect(() => {
    if (previewRev || !projectRev) return;
    const ac = new AbortController();
    loadModelData(projectRev, ac.signal).then((m) => { if (!ac.signal.aborted) { setModelInfo(modelInfoOf(m.bounds, m.instances, m.extras)); setModelFailed(false); } },
      () => { if (!ac.signal.aborted) setModelFailed(true); });
    return () => ac.abort();
  }, [previewRev, projectRev]);
  const waitsForModel = !!projectRev && !modelInfo && !modelFailed;
  const cantRead = () => toast({ title: t('Couldn’t read your 3D model, so the template stayed the same.'), description: t('Check your connection and try again.'), tone: 'danger' });
  /** 지금 모델 정보로 그 템플릿을 만들어 적용한다. 고른 것과 다른 템플릿이 나오면 (모델을 읽지 못했거나 읽은 모델에 단계가 없을 때) 바꾸지 않고 이유를 알린다 */
  const switchNow = (slug: MediaTemplateSlug, chosen?: { base: ProjectSnapshot; steps: { photo: string | null }[] }) => {
    const model = infoRef.current; const src = chosen?.base ?? sRef.current;
    const videoSeconds = Object.fromEntries(Object.entries(d.files as Record<string, QuickFile>).flatMap(([id, f]) => (f.kind === 'video' && f.durationS ? [[id, f.durationS] as const] : [])));
    const r = previewTemplateSwitchStyled(src, slug, { hasBuildSteps: !!p.model?.steps, model, videoSeconds, ...(chosen ? { steps: chosen.steps } : {}) });
    if (r.snapshot.templateSlug !== slug) {
      if (model) toast({ title: t('We couldn’t find build steps in your 3D model, so the template stayed the same.'), tone: 'info' });
      else cantRead();
      return;
    }
    // Photo carousel은 4:5(또는 1:1)가 기본이고 Technique Tutorial은 9:16이 기본이다 (P3 — 바꿀 수 있다): 다른 쪽에서 옮겨 올 때만 맞춘다
    const from = resolveTemplateSlug(src.templateSlug);
    const want = slug === 'photo-carousel' && from !== 'photo-carousel' && !isCarouselAspect(r.snapshot.aspect) ? P3_CONFIG.carousel.defaultAspect : slug === 'technique-tutorial' && from === 'photo-carousel' && r.snapshot.aspect === P3_CONFIG.carousel.defaultAspect ? '9:16' : null;
    const aspected = want ? setAspect(r.snapshot, want) : null;
    applySwitch(aspected?.ok ? aspected.snapshot : r.snapshot);
  };
  /**
   * 조립 덩어리 나누기 화면 (MEDIA_ASSEMBLY_V1): "adopt" = 조립이 기본인 프로젝트를 처음 열 때 한 번 (아래), "reopen" = 조립 패널의 단추. 화면의 단추가 chunkApply를 부른다.
   * 모델 투어 등에서 조립 템플릿으로 바꿀 때는 뜨지 않는다 — 장면을 바꾸기 전에 저장해 둔 덩어리 · 속도(direction.asmKeep)가 그대로 적용된다
   */
  const [chunks, setChunksRaw] = useState<{ kind: 'reopen' | 'adopt' } | null>(null);
  // "adopt" = 처음부터 조립인 프로젝트(?template=assembly): 덩어리를 아직 고른 적이 없으면 처음 연 때 한 번 뜬다. 넘긴 프로젝트는 이 브라우저에 적어 두고 다시 열지 않는다 (조립 패널의 단추로는 언제든)
  const seenKey = `lefa.asmChunks.${p.id}`;
  const setChunks = (v: { kind: 'reopen' | 'adopt' } | null) => { if (!v) { try { localStorage.setItem(seenKey, '1'); } catch { /* 저장소를 못 쓰면 다음에 또 열린다 */ } } setChunksRaw(v); };
  const adoptTried = useRef(false);
  useEffect(() => {
    if (adoptTried.current || !d.assemblyV1 || p.model?.state !== 'ready' || !modelInfo?.instances.length) return;
    adoptTried.current = true;
    if (resolveTemplateSlug(s.templateSlug) !== ASM_SLUG || asmGroupsOf(s) || d.revision > 1) return;
    try { if (localStorage.getItem(seenKey)) return; } catch { return; }
    setChunksRaw({ kind: 'adopt' });
  }, [modelInfo, p.model?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const startTemplate = (slug: MediaTemplateSlug) => switchNow(slug);
  /** 화면의 단추: groups = 고른 덩어리 · null = 추천대로 (아무것도 저장하지 않는다 — 자동 순서). 지금 조립 장면의 덩어리를 바꾼다 (되돌리기 한 단계) */
  const chunkApply = (groups: AssemblyGroup[] | null) => {
    const kind = chunks?.kind; setChunks(null); if (!kind) return;
    if (kind === 'adopt' && !groups) return; // 이미 조립 · 추천 그대로 — 바꿀 것이 없다
    const model = infoRef.current; if (!model) return;
    let done = false;
    edit((x) => { const r = setAsmGroups(x, groups, { model, hasBuildSteps: !!p.model?.steps }); done = r.ok; return r; });
    if (done) { play.seek(0); toast({ title: groups ? t('Assembly chunks: {chunks}', { chunks: t.plural(groups.length, 'chunk') }) : t('Assembly chunks: recommended'), tone: 'success', duration: SHELL_CONFIG.switchToastMs, action: { label: t('Undo'), onClick: () => ed.undo() } }); }
  };
  const pick = (slug: MediaTemplateSlug | 'blank') => {
    if (slug === (resolveTemplateSlug(s.templateSlug) ?? 'blank')) { setPending(null); return; } // 옛 slug(지운 템플릿)는 옮겨 간 템플릿 카드가 지금 것
    if (slug === 'blank') { setPending(null); applySwitch(previewTemplateSwitch(s, 'blank').snapshot); return; }
    // 단계 한도보다 사진이 많으면 단계로 쓸 사진을 고르게 한다 (P3 — 이미 이 템플릿이면 단계를 이어 가니 묻지 않는다)
    if ((slug === 'technique-tutorial' || slug === 'photo-carousel') && !techniqueOf(s) && projectPhotoIds(s).length > P3_CONFIG.steps.max) { setStepChoice(slug); return; }
    if (waitsForModel && !isPhotoTemplate(slug)) { setPending(slug); return; } // 사진 템플릿은 모델 정보가 필요 없다 (실물 창작자 P1)
    setPending(null); startTemplate(slug);
  };
  const setSwitchTo = (slug: MediaTemplateSlug | 'blank' | null) => { if (slug) pick(slug); };
  /** 고른 사진(날짜순)으로 Technique 템플릿을 적용한다: 새로 든 Build Log 사진은 자산에 올린 뒤 */
  const applyStepChoice = (ids: string[], fresh: { id: string; date: string | null }[]) => {
    const slug = stepChoice; setStepChoice(null); if (!slug || !ids.length) return;
    const a = addPhotoAssets(sRef.current, fresh);
    switchNow(slug, { base: a.ok ? a.snapshot : sRef.current, steps: ids.slice(0, P3_CONFIG.steps.max).map((photo) => ({ photo })) });
  };
  // 기다리던 템플릿: 모델이 준비되면 그대로 적용, 모델을 불러오지 못하면 이유를 알리고 버린다
  useEffect(() => {
    if (!pending) return;
    if (modelInfo) { setPending(null); startTemplate(pending); return; }
    if (modelFailed) { setPending(null); cantRead(); }
  }, [pending, modelInfo, modelFailed]); // eslint-disable-line react-hooks/exhaustive-deps
  // 너무 오래 기다리면 (SHELL_CONFIG.modelWaitMs) 기다림을 풀고 알린다 — 카드가 끝없이 "불러오는 중"에 남지 않게
  useEffect(() => {
    if (!pending) return;
    const tm = setTimeout(() => {
      setPending(null);
      toast({ title: t('Your 3D model is taking too long to load, so the template stayed the same.'), description: t('Pick the template again in a moment.'), tone: 'info' });
    }, SHELL_CONFIG.modelWaitMs);
    return () => clearTimeout(tm);
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  // 변환 뒤 다시 적용 (결정 9): 변환 중에 만든 프로젝트 + 모델이 준비됐으면 프로젝트를 열 때 한 번만 묻는다 (저절로 적용하지 않는다)
  const reapplyAsked = useRef<string | null>(null);
  useEffect(() => {
    if (p.model?.state !== 'ready' || reapplyAsked.current === p.id) return;
    if (!needsReapplyAfterConversion(s, p.model.state)) return;
    reapplyAsked.current = p.id;
    const slug = resolveTemplateSlug(s.templateSlug); if (!slug) return;
    // 누른 때의 모델 정보로 만든다 (열 때는 아직 없다 — 없으면 준비될 때까지 기다린다)
    toast({ title: t('The model is ready. Apply the template again?'), tone: 'info', duration: 0,
      action: { label: t('Apply template again'), onClick: () => { if (!infoRef.current && !modelFailedRef.current) setPending(slug); else switchNow(slug); } } }); // 닫기(X)로 닫으면 이번 열기에서는 묻지 않고, 스냅샷의 표시는 다시 적용할 때 지운다
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // 스타일 (영상 연출 3.3): 작품 분류 · 태그 · 부품 수 · 목적에서 고른 제안, 고르면 미리보기를 처음으로 + 되돌리기 토스트
  const suggested = suggestStyle({ ...d.styleHints, partCount: p.model?.parts ?? s.work.partCount, hasSteps: p.model?.steps ?? null,
    title: p.model?.title ?? s.work.title, purpose: findTemplate(s.templateSlug ?? '')?.purpose ?? null })?.style ?? null;
  const style = useStylePick(s, (op) => ed.apply(op), (slug) => {
    play.seek(0);
    toast({ title: slug ? t('Style: {name}', { name: t(findStyle(slug)!.name) }) : t('Style removed'), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } });
  });

  // ?scene=<id> (출력 실패 화면의 "문제 장면으로"): 그 장면을 고르고 재생 헤드를 옮긴 뒤 주소에서 지운다. 없어진 장면이면 지우기만
  const askedScene = params.get('scene');
  useEffect(() => {
    if (!askedScene) return;
    const sc = sRef.current.scenes.find((x) => x.id === askedScene);
    if (sc) { ed.select({ kind: 'scene', id: sc.id }); seekRef.current(sc.startFrame); }
    patchParams((q) => q.delete('scene'));
  }, [askedScene]); // eslint-disable-line react-hooks/exhaustive-deps

  // 내보내기 (패널 또는 그 화면). 보던 비율이 프로젝트 비율이 아니면 그 비율로, 스틸이면 그 프레임
  const exportBlocked = () => { const ba = beforeAfterOf(sRef.current); return !!ba && !ba.afterId; };
  // ?export=1 주소로 직접 들어와도 Before & After의 After가 비어 있으면 패널을 열지 않는다 (단추 길과 같은 규칙)
  const exportOpen = params.get('export') === '1' && !exportBlocked();
  const exportHref = (extra: Record<string, string> = {}) => {
    const u = new URL(exportPanelHref(p.id), 'http://x');
    if (view !== s.aspect) u.searchParams.set('aspect', view);
    for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    return `${u.pathname}${u.search}`;
  };
  const sameScreen = (href: string) => typeof location !== 'undefined' && new URL(href, location.origin).pathname === location.pathname;
  /** 저장(내보내기는 저장된 것을 읽는다) → 패널이면 주소에 더하고, 아니면 그 화면으로 */
  const openExport = async (href: string) => {
    // Before & After는 사진이 두 장이 될 때까지 내보내지 않는다 (실물 창작자 P1 · D 사진 1장)
    if (exportBlocked()) { toast({ title: t('Before & After needs two photos. Add one more to finish.'), tone: 'info' }); return; }
    if (ed.dirty && !(await ed.flush())) { toast({ title: t('Save your changes first. Exporting uses the saved project.'), tone: 'info' }); return; }
    if (sameScreen(href)) patchParams((q) => { new URL(href, location.origin).searchParams.forEach((v, k) => q.set(k, v)); });
    else router.push(href);
  };
  const closeExport = () => patchParams((q) => { q.delete('export'); q.delete('job'); });

  // Quick "Camera" 시점 편집 (D10): 편집 중인 컷 · 시점. 열면 재생 헤드를 그 시점 프레임(컷 처음 · 끝)으로 — 미리보기가 그 시점을 보인다. 컷이 없어지면 닫는다
  const [camEdit, setCamEditRaw] = useState<CameraEditTarget | null>(null);
  /** 편집 칸을 닫은 뒤 포커스를 돌려줄 시점 그림 (Details › Camera가 돌려주고 지운다) */
  const [camFocus, setCamFocus] = useState<CameraEditTarget | null>(null);
  const camRef = useRef(camEdit); camRef.current = camEdit;
  /** 끌어서 둘러본 자세 (조립 템플릿의 후크 · 등장 — 저장 안 함). 재생 헤드가 움직이면 버린다 */
  const [lookRaw, setLook] = useState<{ sceneId: string; frame: number; pose: CameraPose } | null>(null);
  const look = lookRaw && !play.playing && lookRaw.frame === play.frame ? lookRaw : null;
  useEffect(() => { if (play.playing) setLook(null); }, [play.playing]);
  /** 도크의 한 번만 보이는 조작 안내 (끌기 층의 첫 몸짓이나 ×로 닫는다) */
  const camTip = useCameraTip();
  const openCamera = useCallback((target: CameraEditTarget | null) => {
    const back = !target && camRef.current ? camRef.current : null;
    setCamFocus(back);
    // 돌려줄 곳(Details › Camera)이 열려 있지 않으면 (Details 접힘 · 다른 칸) 곧 지운다 — 나중에 그 칸을 열 때 포커스가 튀지 않게
    if (back) setTimeout(() => setCamFocus((cur) => (cur === back ? null : cur)), 1200);
    const sc = target ? sRef.current.scenes.find((x) => x.id === target.sceneId) : null;
    // 조립 템플릿의 후크 · 등장은 시작 · 끝 패널이 맡는다 — 도크를 열지 않고 그 자리로만 간다
    setCamEditRaw(sc && cameraEndsScene(sRef.current, sc) ? null : target);
    if (sc && target) play.seek(target.side === 'start' ? sc.startFrame : sc.startFrame + sc.durationFrames - 1);
  }, [play.seek]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (camEdit && (mode !== 'template' || !s.scenes.some((x) => x.id === camEdit.sceneId && x.kind === 'model'))) setCamEditRaw(null); }, [camEdit, mode, s.scenes]);
  /** Open in Fine-tune: 그 컷을 고르고 Camera 탭으로 */
  const cameraInFineTune = (sceneId: string) => { setCamEditRaw(null); ed.select({ kind: 'scene', id: sceneId }); setTab('camera'); setMode('fine'); };

  // Fine-tune: 고른 장면 · 패널 탭 · 레일 서랍 (모드를 바꿔도 남는다)
  const [tab, setTab] = useState<PanelTab>('scene');
  const [drawer, setDrawer] = useState<RailDrawer>('scenes');
  const scenes = sortedScenes(s.scenes);
  const selection = ed.selection;
  const selClip = selection?.kind === 'clip' ? s.tracks.flatMap((x) => x.clips).find((c) => c.id === selection.id) ?? null : null;
  const sceneOf = selection?.kind === 'scene' ? selection.id : selection?.kind === 'animation' ? selection.sceneId : null;
  const current = scenes.find((x) => x.id === sceneOf) ?? scenes.find((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames) ?? scenes[0]!;
  const sceneLabel = t('Scene {n} · {name}', { n: scenes.indexOf(current) + 1, name: sceneName(t, current) });
  // 이미지 모드: 글자를 고르면 오른쪽 칸이 글자 패널로 바뀐다 (D25). 캔버스에서 누른 글자와 Layers 목록의 줄이 같은 선택(ed.selection) 하나다
  const selText = image ? selectedTextClip(s, selection) : null;
  const pickedText = image ? pickedTextId(s, selection) : null;
  const selectText = useCallback((id: string | null) => ed.select(textPick(sRef.current, id)), [ed.select]); // eslint-disable-line react-hooks/exhaustive-deps
  // 타임라인에서 글자 · 음악 클립이나 모델 애니메이션을 고르면 그 Inspector 탭으로
  useEffect(() => {
    if (selection?.kind === 'animation') setTab('model');
    else if (selection?.kind === 'clip') { const type = s.tracks.find((x) => x.id === selection.trackId)?.type; if (type === 'text' || type === 'audio') setTab(type); else if (type === 'overlay') setDrawer('elements'); }
  }, [selection]); // eslint-disable-line react-hooks/exhaustive-deps
  // 미리보기 선택 툴바의 Length · Transition이 Scene 탭을 연다 (슬라이스 B — editor/text-part-bus)
  useEffect(() => { const on = (e: Event) => { const tab = (e as CustomEvent<{ tab: PanelTab }>).detail?.tab; if (tab) setTab(tab); }; addEventListener(PANEL_TAB_EVENT, on); return () => removeEventListener(PANEL_TAB_EVENT, on); }, []);
  // 고른 장면이 바뀌면 재생 헤드를 그 장면으로 (이미 그 안이면 그대로)
  const lastSel = useRef(sceneOf);
  useEffect(() => {
    if (sceneOf === lastSel.current) return; lastSel.current = sceneOf;
    const sc = scenes.find((x) => x.id === sceneOf);
    if (sc && (play.frame < sc.startFrame || play.frame >= sc.startFrame + sc.durationFrames)) play.seek(sc.startFrame);
  }, [sceneOf]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 다른 비율을 보며 옮긴 글자 · 얹은 것은 그 비율의 따로 둔 자리로 (update-clip-in) */
  const rawDispatch = ed.dispatch;
  const dispatch = useCallback((op: EditorOp) => (op.type === 'update-clip' && op.patch.box && view !== s.aspect
    ? rawDispatch({ ...op, type: 'update-clip-in', aspect: view }) : rawDispatch(op)), [rawDispatch, view, s.aspect]);
  const panelDispatch = useCallback((op: EditorOp) => { const r = dispatch(op); report(r); return r; }, [dispatch, report]);
  const panelProps: Omit<EditorPanelProps, 'compact'> = {
    snapshot: s, dispatch: panelDispatch, selection, select: ed.select, frame: play.frame, seek: play.seek,
    project: { id: p.id, title, aspect: p.aspect, model: p.model, assets: p.assets }, modelBounds: bounds, modelInfo, modelFailed, assemblyV1: !!d.assemblyV1, aspect: view, undoIf: (expected) => { if (ed.present() !== expected) return false; ed.undo(); return true; },
  };

  return {
    t, d, p, s, ed, play, phone, mode, setMode, image, patchParams,
    /** 템플릿 개편(MEDIA_TEMPLATES_V3) 플래그 — 켜진 영상 3D 프로젝트의 새 갤러리 · 5묶음은 tplv3.ts의 galleryV3 · makeV3로 본다 */
    templatesV3: !!d.templatesV3,
    /** 조립 재설계(MEDIA_ASSEMBLY_V1) 플래그 — 켜지면 3D 프로젝트의 새 선택은 조립 · 모델 투어뿐이고 조립 스타일을 고른다 (새 갤러리 · 묶음을 함께 쓴다 — tplv3.ts) */
    assemblyV1: !!d.assemblyV1,
    view, setView, safeAll, setSafe, grid, setGrid, safeOff, setSafeOff, pps, setPps, tl,
    bounds, modelInfo, onModel, onModelFailed, facts, pendingTemplate: pending, stepChoice, setStepChoice, applyStepChoice, modelLoading: !!p.model && p.model.state === 'ready' && !modelInfo && !modelFailed, modelFailed,
    files: d.files as Record<string, QuickFile>,
    report, edit, reveal, preview, closingAsk, setClosingAsk, photoSource: d.photoSource ?? null,
    title, renaming, setRenaming, rename,
    pick, setSwitchTo, moved, dismissMoved,
    chunks, openChunks: () => setChunks({ kind: 'reopen' }), closeChunks: () => setChunks(null), chunkApply,
    suggested, style,
    exportOpen, exportHref, openExport, closeExport, sameScreen, exportBlocked,
    tab, setTab, drawer, setDrawer, scenes, current, sceneLabel, selClip, selText, pickedText, selectText, rawDispatch, dispatch, panelDispatch, panelProps,
    camEdit, look, setLook, camTip, openCamera, cameraInFineTune, camFocus, clearCamFocus: () => setCamFocus(null),
  };
}
export type Shell = ReturnType<typeof useShell>;

export const ShellContext = createContext<Shell | null>(null);
export function useShellContext(): Shell {
  const c = useContext(ShellContext);
  if (!c) throw new Error('useShellContext outside the editor shell');
  return c;
}
