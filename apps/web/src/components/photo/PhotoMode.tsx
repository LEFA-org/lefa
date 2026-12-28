// Photo Mode S1 · 촬영 화면 (PRD v1 PM-01 ~ 12 · IA v1 4 · 7절): 한 작품의 3D 모델을 보면서 구도를 잡고 한 장을 찍는다. S2 설정 패널(PhotoSettingsPanel) · S3 결과(PhotoResultPanel)를 품는다.
// 규칙(설정 · 초기화 · 투명 잠금 · 초안 · 스냅샷 · 촬영 진행 상태)은 @api/lib/photo의 순수 함수가 정본이고 여기는 뷰어 · DOM과 잇는다.
// 이 화면은 작품 편집의 같은 화면 상태다 (?tab=showcase&mode=photo). 주소를 열었다고 촬영 · 저장이 실행되지 않는다 — 촬영은 단추를 눌러야만 한다.
import { AlignHorizontalSpaceAround, ArrowLeft, Box, Camera, Crosshair, Grid3x3, Image as ImageIcon, Maximize, MoreHorizontal, Redo2, RotateCcw, SlidersHorizontal, Undo2, TriangleAlert, Images, ZoomIn } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Manifest, PartsFile, RigFile } from '@lefa/model-package';
import { photoBackgroundCss, ShotError, type CameraState, type FocusResult, type ModelViewer, type ViewState } from '@lefa/viewer';
import type { EdgeMode } from '@lefa/viewer/edge-look';
import { Button, Dialog, NativeSelect } from 'ultima-ds';
import {
  PHOTO_CONFIG, PHOTO_UI_CONFIG, buildSnapshot, canStartShot, settingsFromSnapshot, captureRegion, defaultSettings, draftKey, fromViewerCamera, frameAll, hasUnsavedShot, isPrintedPart, keyToMove, marginsOrthographic, marginsPerspective,
  modelPoints, newRequestId, orbitBy, panBy, parseDraft, photoOutputSize, planShot, serializeDraft, sizeLabel, suggestCompositions, toViewerCamera, viewerLookOf,
  type ApplyAs, type Composition, type PhotoAspect, type PhotoQuality, type PhotoSettings, type SettingSection, type ShotPhase, type ShotSnapshot,
} from '@api/lib/photo';
import { savePhotoResult } from '@/actions/photo-results';
import { ASPECT_ORDER, PhotoSettingsPanel, aspectLabel } from '@/components/photo/PhotoSettingsPanel';
import { PhotoResultPanel } from '@/components/photo/PhotoResultPanel';
import { useT } from '@/lib/i18n';
import { PHOTO_ML_ASPECTS, draftOwner, mlAspectOf, type PhotoOrigin } from '@/lib/photo-ml';
import { sendPhotoEvent } from '@/lib/photo-events';
import { usePhotoResults } from '@/components/photo/usePhotoResults';
import '@/styles/photo-mode.css';

type Vec3 = [number, number, number];
export type PhotoModeProps = {
  workId: string; workTitle: string; revisionId: string; revisionNumber: number;
  /** 사진·3D 화면에서 보던 시점 (없으면 모델의 기본 시점) */
  entryCamera: CameraState | null;
  hasCover: boolean; edges: EdgeMode;
  /** 작품으로 돌아간다 (주소의 mode=photo를 지운다) */
  onExit: () => void;
  /** S-E가 연결한다 — 없으면 S3에서 그 단추를 숨긴다 */
  onUseAsCover?: (resultId: string) => void; onAddToGallery?: (resultId: string) => void;
  /** S5 '촬영 설정으로 열기': 저장한 촬영 설정 · 구도로 시작한다 (초안보다 앞선다) */
  restore?: { snapshot: ShotSnapshot };
  /** 하단의 '촬영한 사진 N'을 눌러 S5로 (없으면 숫자만) */
  onOpenShots?: () => void;
  /** 출발지 (D30): 작품 편집(기본) · Media Lab. Media Lab 출발은 화면비가 이미지 네 가지(기본 4:5)이고 위 · 결과의 문구가 달라진다. 촬영 엔진 · 설정 패널은 같다 */
  origin?: PhotoOrigin;
  /** Media Lab › 이미지 편집기에서 다시 촬영하러 왔다: 결과의 주 버튼이 '편집기에 쓰기' (저장한 결과를 그 프로젝트의 사진으로 바꾼다) */
  onUseInEditor?: (resultId: string) => Promise<string | null>;
  /** '미디어 랩에서 편집': 저장한 결과로 이미지 프로젝트를 만들고 편집기로 간다. 오류 문장(없으면 성공)을 돌려준다 — 없으면 그 단추를 숨긴다 */
  onEditInMediaLab?: (resultId: string, requestId: string) => Promise<string | null>;
  /** 작품에 쓴 직후(Media Lab 출발은 결과 화면에 머문다): 표지 · 갤러리 쓴 표시 (C4) */
  appliedAs?: { as: ApplyAs; resultId: string } | null; onViewWork?: () => void;
};
type Shot = { url: string | null; width: number | null; height: number | null; blob: Blob | null; requestId: string; snapshot: ShotSnapshot | null; source: 'manual' | 'composition' | 'detail'; aspect: PhotoAspect };
type Cand = { c: Composition; url: string | null };

export function PhotoMode(p: PhotoModeProps) {
  const t = useT();
  const { count, last, refresh } = usePhotoResults(p.workId);
  const hostEl = useRef<HTMLDivElement>(null); const viewerRef = useRef<ModelViewer | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'); const [pct, setPct] = useState(0); const [attempt, setAttempt] = useState(0);
  const model = useRef<{ bounds: { min: Vec3; max: Vec3 }; names: Map<string, string>; printed: number; undrawn: number } | null>(null);
  const [host, setHost] = useState({ w: 0, h: 0 });
  const origin: PhotoOrigin = p.origin ?? 'work'; const ml = origin === 'medialab';
  const owner = draftOwner(p.workId, origin);
  const [settings, setSettings] = useState<PhotoSettings>(() => {
    const base = (() => {
      if (p.restore) return settingsFromSnapshot(p.restore.snapshot);
      try { return parseDraft(localStorage.getItem(draftKey(owner)), owner, p.revisionId) ?? defaultSettings(); } catch { return defaultSettings(); }
    })();
    // Media Lab 출발: 화면비는 이미지 네 가지, 처음은 4:5 (저장한 사진을 다시 열어도 '현재 화면'이면 4:5로)
    return ml ? { ...base, aspect: mlAspectOf(base.aspect) } : base;
  });
  const [panel, setPanel] = useState(false); const [section, setSection] = useState<SettingSection | null>('environment');
  const [phase, setPhase] = useState<ShotPhase>({ kind: 'idle' }); const [shot, setShot] = useState<Shot | null>(null);
  const [focus, setFocus] = useState<{ id: string; name: string } | null>(null); const [picking, setPicking] = useState(false);
  // 잘림 경고는 진입 시점을 그대로 보여 주는 동안에는 띄우지 않는다: 직접 구도를 잡거나 화면비를 바꾼 뒤부터 (PRD 2.1)
  const openedAt = useRef(typeof performance === 'undefined' ? 0 : performance.now());
  const readyAt = useRef(0); const armed = useRef(false); const prevAspect = useRef<PhotoAspect | null>(null);
  const [cut, setCut] = useState(false); const [ortho, setOrtho] = useState(false);
  const [canUndo, setCanUndo] = useState(false); const [canRedo, setCanRedo] = useState(false);
  const [cands, setCands] = useState<Cand[]>([]); const [more, setMore] = useState(false);
  const [thumbs, setThumbs] = useState<{ realistic: string | null; clean: string | null }>({ realistic: null, clean: null });
  const [leaving, setLeaving] = useState(false); const [coarse, setCoarse] = useState(false);
  const hist = useRef<{ past: ViewState[]; future: ViewState[]; cur: ViewState | null }>({ past: [], future: [], cur: null });
  const entry = useRef<ViewState | null>(null); const source = useRef<Shot['source']>('manual');
  const queue = useRef<Promise<unknown>>(Promise.resolve()); const abort = useRef<AbortController | null>(null); const urls = useRef<string[]>([]);
  const settingsRef = useRef(settings); settingsRef.current = settings; const focusRef = useRef(focus); focusRef.current = focus;

  const hostRatio = host.w > 0 && host.h > 0 ? host.w / host.h : 1;
  const region = useMemo(() => (host.w > 0 ? captureRegion({ width: host.w, height: host.h }, settings.aspect, hostRatio) : null), [host, settings.aspect, hostRatio]);
  const frameRatio = region ? region.px.w / region.px.h : hostRatio;
  // 폰에서 설정 시트를 열면 미리보기가 줄어든다. 촬영은 시트를 닫고 하므로 '현재 화면'의 크기 · 전체 보기는 닫혀 있던 때의 비율로 잰다
  const sheet = coarse || host.w < 640;
  const closedRatio = useRef(hostRatio); if (!panel) closedRatio.current = hostRatio;
  const out = useMemo(() => photoOutputSize(settings.aspect, settings.quality, hostRatio), [settings.aspect, settings.quality, hostRatio]);

  const blobUrl = (b: Blob) => { const u = URL.createObjectURL(b); urls.current.push(u); return u; };
  /** 뷰어를 한 번에 하나만 그린다 (촬영 · 썸네일이 겹치면 BUSY) */
  const exclusive = <T,>(fn: () => Promise<T>): Promise<T> => { const r = queue.current.then(fn, fn); queue.current = r.catch(() => undefined); return r; };

  // ── 뷰어 · 모델
  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null; setState('loading'); setPct(0);
    const base = `/api/revisions/${p.revisionId}`;
    (async () => {
      try {
        const get = async (f: string) => { const r = await fetch(`${base}/${f}`); if (!r.ok) throw new Error(f); return r.json(); };
        const manifest = (await get('manifest.json')) as Manifest; const parts = (await get('parts.json')) as PartsFile;
        const rig = manifest.files.some((f) => f.path === 'rig.json') ? ((await get('rig.json').catch(() => null)) as RigFile | null) : null;
        if (cancelled || !hostEl.current) return;
        const { ModelViewer } = await import('@lefa/viewer');
        v = new ModelViewer(hostEl.current); viewerRef.current = v;
        await v.load(`${base}/model.glb`, manifest, parts, rig, (f) => !cancelled && setPct(f));
        if (cancelled) return;
        const names = new Map<string, string>(); let printed = 0;
        for (const i of parts.instances) { const d = parts.parts[i.part]; if (d) { names.set(i.id, d.name || d.designation); if (isPrintedPart(d.designation)) printed++; } }
        model.current = { bounds: { min: manifest.model.bounds.min as Vec3, max: manifest.model.bounds.max as Vec3 }, names, printed, undrawn: manifest.unmatched?.undrawn?.length ?? 0 };
        v.setEdges(p.edges);
        if (p.entryCamera) v.setCamera(p.entryCamera, 0);
        v.setDoubleClickFocus(true);
        v.onFocus = (r) => gotFocus(r);
        v.onNavigateEnd = () => { source.current = 'manual'; commit(); };
        const view = v.getView(); entry.current = view; hist.current = { past: [], future: [], cur: view };
        v.setLook(viewerLookOf(settingsRef.current, null));
        // 저장한 사진의 구도로 시작 (원래 시점은 진입 때 그대로 — 실행 취소 · 원래 시점으로 돌아갈 수 있다)
        if (p.restore) { v.applyShotCamera(toViewerCamera(p.restore.snapshot.camera), frameRatioNow(), 0); hist.current = { past: [view], future: [], cur: v.getView() }; }
        setOrtho(v.orthographic); readyAt.current = Date.now(); setState('ready');
        sendPhotoEvent('photo_opened', p.workId, { stage: 'open', ms: Math.round(performance.now() - openedAt.current) });
      } catch { if (!cancelled) setState('error'); }
    })();
    return () => { cancelled = true; v?.dispose(); viewerRef.current = null; };
    // 모델 버전이 같으면 한 번만 연다 (설정 · 카메라는 아래 효과들이 따로 건다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.revisionId, attempt]);

  // 화면 영역 크기 (촬영 영역 마스크 · '현재 화면' 비율)
  useEffect(() => {
    const el = hostEl.current; if (!el) return;
    const ro = new ResizeObserver(() => setHost({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setHost({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  useEffect(() => { setCoarse(window.matchMedia?.('(pointer: coarse)').matches ?? false); }, []);
  useEffect(() => () => { for (const u of urls.current) URL.revokeObjectURL(u); }, []);

  // ── 설정 → 뷰어 · 뒤 배경 · 초안
  useEffect(() => {
    const v = viewerRef.current; if (state !== 'ready' || !v) return;
    v.setLook(viewerLookOf(settings, null));
    const el = hostEl.current; const bg = viewerLookOf(settings, null).background;
    if (el) el.style.background = bg.type === 'transparent' ? 'var(--lf-checker, var(--color-bg-surface-2))' : photoBackgroundCss(bg, { width: el.clientWidth || 1, height: el.clientHeight || 1 });
  }, [settings, state, host]);
  useEffect(() => {
    const d = defaultSettings(); const same = JSON.stringify(settings) === JSON.stringify(d);
    const id = window.setTimeout(() => {
      try { if (same && !localStorage.getItem(draftKey(owner))) return; localStorage.setItem(draftKey(owner), serializeDraft(owner, p.revisionId, settings)); } catch { /* 저장소를 못 쓰면 초안만 건너뛴다 */ }
    }, PHOTO_UI_CONFIG.draftSaveMs);
    return () => window.clearTimeout(id);
  }, [settings, owner, p.revisionId]);

  // ── 구도 기록 (실행 취소 · 다시 실행 · 원래 시점)
  const syncHist = () => { setCanUndo(hist.current.past.length > 0); setCanRedo(hist.current.future.length > 0); };
  const commit = useCallback(() => {
    const v = viewerRef.current; if (!v) return; const h = hist.current;
    if (Date.now() - readyAt.current > PHOTO_UI_CONFIG.entryQuietMs) armed.current = true;
    if (h.cur) { h.past.push(h.cur); if (h.past.length > PHOTO_UI_CONFIG.historyDepth) h.past.shift(); }
    h.future = []; h.cur = v.getView(); syncHist(); setOrtho(v.orthographic); checkCut();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** 움직임이 끝난 뒤 지금 구도를 기록 (프로그램이 옮긴 구도: 추천 · 전체 보기 · 수평 맞춤 · 접사) */
  const settle = useCallback((before?: ViewState) => {
    const v = viewerRef.current; if (!v) return; const h = hist.current; armed.current = true;
    if (before ?? h.cur) { h.past.push((before ?? h.cur)!); if (h.past.length > PHOTO_UI_CONFIG.historyDepth) h.past.shift(); }
    h.future = []; syncHist();
    window.setTimeout(() => { h.cur = viewerRef.current?.getView() ?? h.cur; setOrtho(viewerRef.current?.orthographic ?? false); checkCut(); }, PHOTO_UI_CONFIG.settleMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const undo = () => { const v = viewerRef.current; const h = hist.current; const prev = h.past.pop(); if (!v || !prev) return; if (h.cur) h.future.push(h.cur); h.cur = prev; v.setView(prev, 250); syncHist(); window.setTimeout(() => { setOrtho(v.orthographic); checkCut(); }, 300); };
  const redo = () => { const v = viewerRef.current; const h = hist.current; const next = h.future.pop(); if (!v || !next) return; if (h.cur) h.past.push(h.cur); h.cur = next; v.setView(next, 250); syncHist(); window.setTimeout(() => { setOrtho(v.orthographic); checkCut(); }, 300); };
  const toOriginal = () => { const v = viewerRef.current; if (!v || !entry.current) return; const before = hist.current.cur ?? undefined; v.setView(entry.current, 450); clearFocus(); settle(before); };

  /** 프레임 안에 모델이 다 들어오는가 ('일부가 잘려요'). 접사 중에는 경고하지 않는다 */
  const checkCut = () => {
    const v = viewerRef.current; const m = model.current; if (!v || !m || focusRef.current || !armed.current) { setCut(false); return; }
    const cam = fromViewerCamera(v.getShotCamera(frameRatioNow()));
    const pts = modelPoints(m.bounds);
    const r = cam.projection.kind === 'orthographic' ? marginsOrthographic(cam.position, cam.target, cam.projection.height, frameRatioNow(), pts) : marginsPerspective(cam.position, cam.target, cam.projection.fovDeg, frameRatioNow(), pts);
    setCut(!r.inView || r.min < 0);
  };
  const frameRatioNow = () => { const el = hostEl.current; const w = el?.clientWidth || 1, h = el?.clientHeight || 1; const r = captureRegion({ width: w, height: h }, settingsRef.current.aspect, w / h); return r.px.w / r.px.h; };
  useEffect(() => {
    if (state !== 'ready') return;
    if (prevAspect.current !== null && prevAspect.current !== settings.aspect) armed.current = true;
    prevAspect.current = settings.aspect; checkCut(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [settings.aspect, host, state]);

  // ── 조작: 전체 보기 · 수평 맞춤 · 렌즈 · 초점 · 추천 구도
  const shotCam = () => { const v = viewerRef.current!; return fromViewerCamera(v.getShotCamera(frameRatioNow())); };
  const applyCam = (cam: ReturnType<typeof shotCam>, ms = 450) => { const v = viewerRef.current; if (!v) return; const before = hist.current.cur ?? undefined; v.applyShotCamera(toViewerCamera(cam), frameRatioNow(), ms); settle(before); };
  const onFrameAll = () => { const m = model.current; if (!m || !viewerRef.current) return; clearFocus(); const r = panel && sheet && settingsRef.current.aspect === 'current' ? Math.min(frameRatioNow(), closedRatio.current) : frameRatioNow(); applyCam(frameAll({ min: m.bounds.min, max: m.bounds.max }, shotCam(), r)); };
  const onLevel = () => { const v = viewerRef.current; if (!v) return; const before = hist.current.cur ?? undefined; v.levelHorizon(); settle(before); };
  const setLens = (lens: PhotoSettings['lens']) => {
    const v = viewerRef.current; if (!v || v.orthographic) return;
    const before = hist.current.cur ?? undefined; v.setLens(PHOTO_CONFIG.lenses[lens].fovDeg); settle(before);
  };
  const clearFocus = () => { setFocus(null); setPicking(false); viewerRef.current?.select(null); };
  const gotFocus = (r: FocusResult) => {
    const v = viewerRef.current; if (!v) return;
    source.current = 'detail';
    if (r.id) { v.select(r.id); setFocus({ id: r.id, name: model.current?.names.get(r.id) ?? '' }); } else setFocus(null);
    setPicking(false); settle(hist.current.cur ?? undefined); setCut(false);
  };
  const tapFocus = (clientX: number, clientY: number) => {
    const v = viewerRef.current; const el = hostEl.current; if (!v || !el) return;
    const b = el.getBoundingClientRect(); const r = v.focusPick(clientX - b.left, clientY - b.top, { select: true }); if (r) gotFocus(r);
  };
  const closer = () => { const v = viewerRef.current; if (!v) return; v.pushView(); const before = hist.current.cur ?? undefined; v.zoomBy(0.55, 350); settle(before); };
  const previous = () => { const v = viewerRef.current; if (!v) return; if (v.previousView()) { clearFocus(); window.setTimeout(() => { hist.current.cur = v.getView(); checkCut(); }, PHOTO_UI_CONFIG.settleMs); } else clearFocus(); };
  const pickComposition = (c: Composition) => {
    const v = viewerRef.current; const m = model.current; if (!v || !m) return;
    // 후보는 지금 프레임 비율로 다시 맞춘다 (화면비를 바꾸면 거리가 달라진다)
    const s = suggestCompositions({ bounds: m.bounds, ratio: frameRatioNow(), current: { position: shotCam().position, target: shotCam().target }, upTo: 'all' }).items.find((x) => x.id === c.id) ?? c;
    clearFocus(); source.current = 'composition'; applyCam(s.camera); setMore(false);
    sendPhotoEvent('composition_selected', p.workId, { stage: 'composition' });
  };
  // 도구 줄의 초점 선택: 다음 클릭 한 번이 접사
  useEffect(() => {
    const el = hostEl.current; if (!picking || !el) return;
    const on = (e: PointerEvent) => { e.stopPropagation(); tapFocus(e.clientX, e.clientY); };
    el.addEventListener('click', on as unknown as EventListener, { capture: true, once: true }); return () => el.removeEventListener('click', on as unknown as EventListener, { capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picking]);
  // 두 번 탭 = 접사 (터치)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const n = performance.now(); const l = lastTap.current; const D = PHOTO_UI_CONFIG.doubleTap;
    if (l && n - l.t < D.ms && Math.hypot(e.clientX - l.x, e.clientY - l.y) < D.px) { lastTap.current = null; tapFocus(e.clientX, e.clientY); } else lastTap.current = { t: n, x: e.clientX, y: e.clientY };
  };
  // 키보드: 뷰어에 포커스가 있을 때만 (입력 칸 편집 중에는 아니다)
  const onKeyDown = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName; if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const mv = keyToMove(e); const v = viewerRef.current; if (!mv || !v) return;
    e.preventDefault(); const c = v.getCamera(); const before = hist.current.cur ?? undefined;
    if (mv.kind === 'orbit') v.setCamera({ ...c, position: orbitBy(c.position as Vec3, c.target as Vec3, mv.azDeg, mv.elDeg) }, 120);
    else if (mv.kind === 'pan') { const n = panBy(c.position as Vec3, c.target as Vec3, mv.right, mv.up); v.setCamera({ ...c, position: n.position, target: n.target }, 120); }
    else v.zoomBy(mv.factor, 120);
    source.current = 'manual'; settle(before);
  };

  // ── 추천 구도 · 브릭 표현 썸네일: 지금 설정으로 작게 그린다 (촬영 · 썸네일은 한 번에 하나)
  const renderSmall = useCallback((cam: ReturnType<typeof fromViewerCamera>, s: PhotoSettings, ratio: number) => exclusive(async () => {
    const v = viewerRef.current; if (!v) return null;
    const T = PHOTO_UI_CONFIG.thumbs;
    try {
      const r = await v.captureShot({ camera: toViewerCamera(cam), look: viewerLookOf(s, null) }, { size: { width: T.width, height: Math.round(T.width / ratio) }, transparent: s.look.transparent });
      return blobUrl(r.blob);
    } catch { return null; }
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const m = model.current; const v = viewerRef.current; if (state !== 'ready' || !m || !v) return;
    let dead = false;
    const id = window.setTimeout(async () => {
      const T = PHOTO_UI_CONFIG.thumbs; const cur = shotCam();
      const s = suggestCompositions({ bounds: m.bounds, ratio: T.ratio, current: { position: cur.position, target: cur.target }, upTo: more ? 'all' : 'initial' });
      const next: Cand[] = [];
      for (const c of s.items) { if (dead) return; next.push({ c, url: await renderSmall(c.camera, settings, T.ratio) }); }
      if (!dead) setCands(next);
    }, PHOTO_UI_CONFIG.thumbs.debounceMs);
    return () => { dead = true; window.clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, settings.look, settings.material, more]);
  const needThumbs = panel && section === 'material';
  useEffect(() => {
    const m = model.current; if (state !== 'ready' || !m || !needThumbs) return; let dead = false;
    const id = window.setTimeout(async () => {
      const cam = shotCam(); const ratio = PHOTO_UI_CONFIG.thumbs.ratio;
      const a = await renderSmall(cam, { ...settings, material: 'realistic' }, ratio); if (dead) return;
      const b = await renderSmall(cam, { ...settings, material: 'clean' }, ratio); if (!dead) setThumbs({ realistic: a, clean: b });
    }, PHOTO_UI_CONFIG.thumbs.debounceMs);
    return () => { dead = true; window.clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, needThumbs, settings.look]);

  // ── 촬영 → PNG → 비공개 저장 (렌더 성공과 계정 보관 성공은 따로 표시한다)
  const saveShot = async (s: Shot) => {
    if (!s.blob || !s.snapshot) return;
    setPhase({ kind: 'saving' });
    try {
      const form = new FormData(); form.set('file', new File([s.blob], 'photo.png', { type: 'image/png' }));
      const r = await savePhotoResult(p.workId, { requestId: s.requestId, revisionId: p.revisionId, snapshot: s.snapshot, source: s.source }, form);
      if (r && 'ok' in r) { setPhase({ kind: 'saved', resultId: r.result.id }); refresh(); return; }
      const e = r as { error?: string; params?: Record<string, string | number>; retry?: { maxLongSide: number } | null } | undefined;
      sendPhotoEvent('photo_failed', p.workId, { stage: 'save', code: 'SAVE_REJECTED' });
      setPhase({ kind: 'save_failed', message: e?.error ? t(e.error, e.params) : '', retryMaxLongSide: e?.retry?.maxLongSide ?? null });
    } catch { sendPhotoEvent('photo_failed', p.workId, { stage: 'save', code: 'SAVE_FAILED' }); setPhase({ kind: 'save_failed', message: '', retryMaxLongSide: null }); }
  };
  const takeShot = async (qualityOverride?: PhotoQuality) => {
    const v = viewerRef.current; const m = model.current;
    if (!v || !m || !canStartShot(phase) || phase.kind === 'rendering') return;
    const s: PhotoSettings = qualityOverride ? { ...settingsRef.current, quality: qualityOverride } : settingsRef.current;
    if (qualityOverride) setSettings(s);
    const plan = planShot(s, hostRatio);
    const requestId = newRequestId();
    const stub: Shot = { url: null, width: null, height: null, blob: null, requestId, snapshot: null, source: focusRef.current ? 'detail' : source.current, aspect: s.aspect };
    setShot(stub);
    if (!plan.check.ok) { sendPhotoEvent('photo_failed', p.workId, { stage: 'render', code: 'TOO_LARGE' }); setPhase({ kind: 'render_failed', code: 'TOO_LARGE', suggest: plan.check.suggest }); return; }
    sendPhotoEvent('capture_requested', p.workId, { stage: 'render' });
    const t0 = performance.now();
    const ctl = new AbortController(); abort.current = ctl; setPhase({ kind: 'rendering' });
    try {
      const ratio = frameRatioNow();
      const camera = shotCam();
      const snapshot = buildSnapshot({ settings: s, revisionId: p.revisionId, frontYawDeg: null, bounds: { min: m.bounds.min, max: m.bounds.max }, camera, hostRatio: ratio, focusPartId: focusRef.current?.id ?? null });
      const res = await exclusive(() => v.captureShot({ camera: toViewerCamera(snapshot.camera), look: viewerLookOf(s, null) }, { size: plan.size, transparent: s.look.transparent, signal: ctl.signal }));
      sendPhotoEvent('render_finished', p.workId, { stage: 'render', ms: Math.round(performance.now() - t0) });
      const next: Shot = { ...stub, url: blobUrl(res.blob), width: res.width, height: res.height, blob: res.blob, snapshot };
      setShot(next); await saveShot(next);
    } catch (e) {
      if (e instanceof ShotError && e.code === 'ABORTED') { setShot(null); setPhase({ kind: 'idle' }); return; }
      const big = e instanceof ShotError && (e.code === 'TOO_LARGE' || e.code === 'OUT_OF_MEMORY');
      sendPhotoEvent('photo_failed', p.workId, { stage: 'render', code: e instanceof ShotError ? e.code : 'RENDER_FAILED' });
      setPhase({ kind: 'render_failed', code: e instanceof ShotError ? e.code : 'RENDER_FAILED', suggest: big && s.quality === 'default' ? 'light' : null });
    }
  };
  const download = () => {
    if (!shot?.url) return; const a = document.createElement('a'); a.href = shot.url; a.download = `lefa-photo-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.png`; document.body.appendChild(a); a.click(); a.remove();
    sendPhotoEvent('photo_downloaded', p.workId, { stage: 'download' });
  };
  const continueShooting = () => { setShot(null); setPhase({ kind: 'idle' }); setEditError(null); };
  // 미디어 랩에서 편집 · 편집기에 쓰기: 저장한 결과가 있어야 한다. 성공하면 부모가 편집기로 옮긴다 (그동안 단추는 '여는 중'). 같은 결과로 다시 눌러도 같은 요청 번호 — 서버가 같은 프로젝트를 돌려준다
  const [editBusy, setEditBusy] = useState(false); const [editError, setEditError] = useState<string | null>(null);
  const editReq = useRef(new Map<string, string>());
  const runEdit = async (job: (resultId: string, requestId: string) => Promise<string | null>) => {
    if (phase.kind !== 'saved' || editBusy) return; const rid = phase.resultId;
    let req = editReq.current.get(rid); if (!req) { req = newRequestId(); editReq.current.set(rid, req); }
    setEditBusy(true); setEditError(null);
    const err = await job(rid, req).catch(() => '');
    if (err !== null) { setEditBusy(false); setEditError(err); }
  };
  const unsaved = hasUnsavedShot(phase) && !!shot?.blob;
  useEffect(() => {
    if (!unsaved) return; const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', on); return () => window.removeEventListener('beforeunload', on);
  }, [unsaved]);
  const back = () => { if (unsaved) setLeaving(true); else p.onExit(); };
  // Escape: 가장 위의 것부터 닫는다 (결과 → 설정 패널 → 초점 선택)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || leaving) return;
      if (shot) return;
      if (panel) { setPanel(false); document.getElementById('photo-settings-btn')?.focus(); } else if (picking) setPicking(false);
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [panel, picking, shot, leaving]);

  const m = model.current;
  const printNote = m && m.undrawn > 0 ? { kind: 'parts' as const, count: m.undrawn } : m && m.printed > 0 ? { kind: 'prints' as const, count: m.printed } : null;
  const shooting = phase.kind === 'rendering' || phase.kind === 'saving';
  const ready = state === 'ready';
  const aspects = ml ? PHOTO_ML_ASPECTS : ASPECT_ORDER;
  const backLabel = ml ? (p.onUseInEditor ? t('Back to the editor') : t.ctx('Back to Media Lab', 'photo')) : t('Back to work');
  const hint = picking ? t('Choose a part') : coarse ? t('Double-tap to focus on that part') : t('Double-click to focus on that part');

  // 폰은 촬영 단추 옆 자리가 좁아 짧은 말 ("사진 0")
  const countLabel = <><span className="lf-ph__countfull">{t('Shots {n}', { n: count })}</span><span className="lf-ph__countshort">{t('Photos {n}', { n: count })}</span></>;

  return (
    <div className="lf-ph" role="region" aria-label={t('Photo shoot')} data-testid="photo-mode" data-state={state} data-phase={phase.kind}>
      <div className="lf-ph__main" aria-hidden={shot ? true : undefined} {...(shot ? { inert: true } : {})}>
        <header className="lf-ph__top">
          <div className="lf-ph__topl">
            <button type="button" className="lf-ph__icon" aria-label={backLabel} onClick={back} data-testid="photo-exit"><ArrowLeft size={18} aria-hidden /></button>
            <span className="lf-ph__crumb"><span className="lf-ph__crumbback">{backLabel} <i aria-hidden>/</i> </span><b className="lf-clamp1">{p.workTitle}</b></span>
            <span className="lf-ph__badge"><Box size={13} aria-hidden />{t('Model v{n}', { n: p.revisionNumber })}</span>
          </div>
          <div className="lf-ph__topc" role="toolbar" aria-label={t('Undo and view')}>
            <button type="button" className="lf-ph__icon" aria-label={t('Undo')} disabled={!ready || !canUndo} onClick={undo} data-testid="photo-undo"><Undo2 size={18} aria-hidden /></button>
            <button type="button" className="lf-ph__icon" aria-label={t('Redo')} disabled={!ready || !canRedo} onClick={redo} data-testid="photo-redo"><Redo2 size={18} aria-hidden /></button>
            <button type="button" className="lf-ph__text" disabled={!ready} onClick={toOriginal} data-testid="photo-original"><RotateCcw size={16} aria-hidden /><span>{t('Original view')}</span></button>
          </div>
          <div className="lf-ph__topr">
            <NativeSelect aria-label={t('Frame')} value={settings.aspect} onChange={(e) => setSettings((s) => ({ ...s, aspect: e.target.value as PhotoAspect }))} className="lf-ph__aspect" data-testid="photo-aspect">
              {aspects.map((a) => <option key={a} value={a}>{aspectLabel(t, a)}</option>)}
            </NativeSelect>
            <button type="button" id="photo-settings-btn" className="lf-ph__text lf-ph__text--set" aria-expanded={panel} aria-controls="photo-settings" onClick={() => setPanel((o) => !o)} data-testid="photo-settings-btn" data-on={panel || undefined}>
              <SlidersHorizontal size={16} aria-hidden /><span>{t('Shooting settings')}</span>
            </button>
          </div>
        </header>

        <div className="lf-ph__body" data-panel={panel || undefined}>
          <div className="lf-ph__stagewrap">
            <div className="lf-ph__stage" role="group" aria-label={t('3D view. Use the arrow keys to turn, Shift with the arrow keys to move, plus and minus to zoom.')} tabIndex={0} onKeyDown={onKeyDown} onPointerUp={onPointerUp}>
              <div ref={hostEl} className="lf-ph__canvas" data-testid="photo-canvas" />
              {ready && region && settings.aspect !== 'current' && (
                <div className="lf-ph__mask" aria-hidden style={{ left: region.px.x, top: region.px.y, width: region.px.w, height: region.px.h }} data-testid="photo-mask" />
              )}
              {ready && region && settings.guides && (
                <div className="lf-ph__guides" aria-hidden style={{ left: region.px.x, top: region.px.y, width: region.px.w, height: region.px.h }} data-testid="photo-guides"><i /><i /><i /><i /></div>
              )}
              {ml && ready && <span className="lf-ph__origin" data-testid="photo-ml-chip"><ImageIcon size={14} aria-hidden />{t('Media Lab image · {ratio}', { ratio: aspectLabel(t, settings.aspect) })}</span>}
              {state === 'loading' && <div className="lf-ph__state" role="status">{t('Loading the 3D view… {pct}%', { pct: Math.round(pct * 100) })}</div>}
              {state === 'error' && <div className="lf-ph__state" role="alert"><TriangleAlert size={18} aria-hidden />{t('Couldn’t load the 3D model.')}<Button size="sm" variant="secondary" onClick={() => setAttempt((a) => a + 1)}>{t('Try again')}</Button></div>}
              {ready && (
                <div className="lf-ph__chips">
                  {cut && <span className="lf-ph__chip lf-ph__chip--warn" role="status" data-testid="photo-cut"><TriangleAlert size={14} aria-hidden />{t('Part of the model is cut off')}<button type="button" onClick={onFrameAll}>{t('Frame all')}</button></span>}
                  {focus ? (
                    <span className="lf-ph__chip" data-testid="photo-focus"><Crosshair size={14} aria-hidden />{focus.name ? t('Focus · {name}', { name: focus.name }) : t.ctx('Focus', 'photo')}
                      <button type="button" onClick={closer} data-testid="photo-closer"><ZoomIn size={14} aria-hidden />{t('Get closer')}</button>
                      <button type="button" onClick={previous} data-testid="photo-previous"><RotateCcw size={14} aria-hidden />{t('Previous view')}</button></span>
                  ) : <span className="lf-ph__chip lf-ph__chip--hint">{hint}</span>}
                </div>
              )}
            </div>
            <div className="lf-ph__tools" role="toolbar" aria-label={t('Composition tools')}>
              <button type="button" className="lf-ph__tool" aria-label={t('Select focus')} aria-pressed={picking} disabled={!ready} onClick={() => setPicking((x) => !x)} data-testid="photo-pick"><Crosshair size={16} aria-hidden /><span>{t('Select focus')}</span></button>
              <button type="button" className="lf-ph__tool" aria-label={t('Frame all')} disabled={!ready} onClick={onFrameAll} data-testid="photo-frameall"><Maximize size={16} aria-hidden /><span>{t('Frame all')}</span></button>
              <button type="button" className="lf-ph__tool" aria-label={t('Level horizon')} disabled={!ready} onClick={onLevel} data-testid="photo-level"><AlignHorizontalSpaceAround size={16} aria-hidden /><span>{t('Level horizon')}</span></button>
              <button type="button" className="lf-ph__tool" aria-label={t('Guides')} aria-pressed={settings.guides} disabled={!ready} onClick={() => setSettings((s) => ({ ...s, guides: !s.guides }))} data-testid="photo-guides-btn"><Grid3x3 size={16} aria-hidden /><span>{t('Guides')}</span></button>
              {/* 폰에서는 원래 시점이 도구 줄에 있다 (머리글에는 되돌리기 · 다시 실행만) */}
              <button type="button" className="lf-ph__tool lf-ph__tool--orig" aria-label={t('Original view')} disabled={!ready} onClick={toOriginal} data-testid="photo-original-m"><RotateCcw size={16} aria-hidden /></button>
              <NativeSelect aria-label={t('Frame')} value={settings.aspect} onChange={(e) => setSettings((s) => ({ ...s, aspect: e.target.value as PhotoAspect }))} className="lf-ph__aspect lf-ph__aspect--m" data-testid="photo-aspect-m">
                {aspects.map((a) => <option key={a} value={a}>{aspectLabel(t, a)}</option>)}
              </NativeSelect>
            </div>
          </div>
          {panel && (
            <aside id="photo-settings" className="lf-ph__panel" aria-label={t('Shooting settings')}>
              <PhotoSettingsPanel settings={settings} onChange={(s) => { setSettings(s); if (s.lens !== settings.lens) setLens(s.lens); }} onClose={() => { setPanel(false); document.getElementById('photo-settings-btn')?.focus(); }}
                open={section} onOpenChange={setSection} hostRatio={sheet && host.w <= 640 ? closedRatio.current : hostRatio} ortho={ortho} onLevelHorizon={onLevel} onFrameAll={onFrameAll} onFocusSelect={() => { setPicking(true); setPanel(false); }}
                printNote={printNote} materialThumbs={thumbs} variant={sheet ? 'sheet' : 'side'} {...(ml ? { aspects } : {})} />
            </aside>
          )}
        </div>

        <footer className="lf-ph__bar">
          <div className="lf-ph__comps" role="group" aria-label={t('Suggested compositions')} aria-busy={ready && !cands.length}>
            <span className="lf-ph__cap">{t('Suggested views')}</span>
            <ul>
              {(cands.length ? cands : Array.from({ length: PHOTO_CONFIG.compose.initialCount }, () => null)).map((c, i) => (
                <li key={c?.c.id ?? i}>
                  <button type="button" disabled={!ready || !c} onClick={() => c && pickComposition(c.c)} data-testid={c ? `photo-comp-${c.c.id}` : undefined} aria-label={c ? compLabel(t, c.c.id) : t('Loading')}>
                    <span className={`lf-ph__thumb${c ? '' : ' lf-ph__thumb--load'}`} data-testid={c ? undefined : 'photo-thumb-loading'}>{c?.url ? <img src={c.url} alt="" /> : null}</span><span>{c ? compLabel(t, c.c.id) : ''}</span>
                  </button>
                </li>
              ))}
              <li><button type="button" className="lf-ph__more" disabled={!ready} aria-expanded={more} aria-label={t('More compositions')} onClick={() => setMore((x) => !x)} data-testid="photo-more"><span className="lf-ph__thumb lf-ph__thumb--more"><MoreHorizontal size={20} aria-hidden /></span><span>{t('More')}</span></button></li>
            </ul>
          </div>
          <div className="lf-ph__shutterwrap">
            <button type="button" className="lf-ph__shutter" disabled={!ready || shooting} onClick={() => takeShot()} data-testid="photo-shutter" aria-label={t('Take photo')}>
              <Camera size={20} aria-hidden /><span>{t('Shoot')}</span>
            </button>
            <span className="lf-ph__size" data-testid="photo-size">PNG · {sizeLabel(out)}</span>
          </div>
          <div className="lf-ph__recent" data-testid="photo-recent">
            {last?.url && <span className="lf-ph__rthumb"><img src={last.url} alt="" /></span>}
            {p.onOpenShots
              ? <button type="button" className="lf-ph__count" onClick={p.onOpenShots} data-testid="photo-open-shots"><Images size={14} aria-hidden />{countLabel}</button>
              : <span className="lf-ph__count"><Images size={14} aria-hidden />{countLabel}</span>}
          </div>
        </footer>
      </div>

      {shot && (
        <div className="lf-ph__result">
          <PhotoResultPanel workTitle={p.workTitle} modelVersion={p.revisionNumber} imageUrl={shot.url} width={shot.width} height={shot.height} aspectLabel={aspectLabel(t, shot.aspect)}
            phase={phase} hasCover={p.hasCover} onBack={back} onRetrySave={() => saveShot(shot)} onDownload={download} onContinue={continueShooting}
            onCancelRender={() => abort.current?.abort()} onRetake={(q) => { continueShooting(); window.setTimeout(() => takeShot(q), 0); }}
            origin={origin} backLabel={backLabel} appliedAs={phase.kind === 'saved' && p.appliedAs?.resultId === phase.resultId ? p.appliedAs.as : null} onViewWork={p.onViewWork}
            onEdit={p.onEditInMediaLab && !p.onUseInEditor ? () => runEdit(p.onEditInMediaLab!) : undefined} onUseInEditor={p.onUseInEditor ? () => runEdit((rid) => p.onUseInEditor!(rid)) : undefined} editBusy={editBusy} editError={editError}
            onUseAsCover={p.onUseInEditor ? undefined : p.onUseAsCover && phase.kind === 'saved' ? () => p.onUseAsCover!(phase.resultId) : p.onUseAsCover ? () => undefined : undefined}
            onAddToGallery={p.onUseInEditor ? undefined : p.onAddToGallery && phase.kind === 'saved' ? () => p.onAddToGallery!(phase.resultId) : p.onAddToGallery ? () => undefined : undefined} />
        </div>
      )}

      <Dialog open={leaving} onOpenChange={setLeaving} size="sm" title={t('This photo isn’t saved yet')} description={t('If you leave now, the photo can disappear. Save it first, or download the PNG.')}
        footer={<>
          <Button variant="secondary" onClick={() => setLeaving(false)}>{t('Keep editing')}</Button>
          <Button variant="secondary" onClick={() => { setLeaving(false); p.onExit(); }} data-testid="photo-discard">{t('Leave without saving')}</Button>
          <Button variant="primary" onClick={async () => { setLeaving(false); if (shot) { await saveShot(shot); } p.onExit(); }}>{t('Save and leave')}</Button>
        </>} />
    </div>
  );
}

const compLabel = (t: ReturnType<typeof useT>, id: Composition['id']) => t.ctx(({ three_quarter: 'Three-quarter', low: 'Low angle', side: 'Side', top: 'From above', back: 'Back', isometric: 'Isometric' } as const)[id], 'photo');
