import { AlertTriangle, Box, Camera, Check, ChevronLeft, ChevronRight, Crosshair, Diff, Expand, Info, Link2, Loader2, MapPin, MessageSquarePlus, MessageSquareReply, Minus, Pause, Pencil, Play, MousePointer2, Plus, Rotate3d, RotateCcw, Route, Scan, Share2, Shrink, X } from 'lucide-react';
import Link from '@/components/Link';
import { useRouter } from '@/lib/navigation';
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Alert, Button, DropdownMenu, IconButton, MenuItem, NativeSelect, Progress, Tag, Textarea, Tooltip, useToast } from 'ultima-ds';
import type { AnalysisFile, ConnectionsFile, Manifest, PartsFile, PosesFile, RevisionFile, RigFile, ShotsFile } from '@lefa/model-package';
import type { CameraState, Hit, ModelViewer, ScreenPin } from '@lefa/viewer';
import { isHeavyModel, shownEdges, type EdgeMode } from '@lefa/viewer/edge-look';
import { addAnnotation, type AnnotationResult } from '@/actions/annotations';
import { editComment } from '@/actions/comments';
import { saveSnapshot } from '@/actions/studio';
import { type StagePin, type Vec3 } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { EdgesControl, ownerNote, useEdgeChoice } from './EdgesControl';
import { useLoginPrompt } from './LoginPrompt';
import { useViewerQuality } from '@/lib/viewer-quality';

type Pkg = { manifest: Manifest; parts: PartsFile; rig: RigFile | null; poses: PosesFile | null; connections: ConnectionsFile | null; shots: ShotsFile | null; analysis: AnalysisFile | null; diff: RevisionFile | null };
export type StageMode = 'rotate' | 'select' | 'comment';
/** 바깥(토론 패널 · 댓글 입력)에서 무대를 움직이는 손잡이 */
/** 스레드에 답하며 3D에 핀을 단다 (05-08): 그 스레드의 맨 위 댓글 */
export type ReplyTarget = { commentId: string; number: number | null; author: string };
export type StageApi = { openPin: (n: number) => void; startComment: (reply?: ReplyTarget) => void; setMode: (m: StageMode) => void };
type Props = {
  revisionId: string; target: { kind: 'post' | 'project'; id: string }; pins: StagePin[]; pin?: number; signedIn: boolean; canAnnotate: boolean;
  /** 3D 댓글은 프로젝트에 모인다 — 게시물의 3D 화면이면 그 게시물(출처)과 프로젝트 이름 (댓글 칸에 어디에 달리는지 적는다) */
  origin?: { postId: string; projectTitle: string } | null;
  outdated?: { latestHref: string } | null; height?: number | string; initialPose?: string;
  /** 조립 설명서: 이 단계까지만 보이고, 주석 · 포즈는 끈다 */
  step?: number;
  /** 조립 설명서 (10-03): 이 부품들(인스턴스 id)을 강조 — 단계 부품 목록에서 가리킨 줄. 단계 모드에서만 */
  hotIds?: string[];
  /** 프로젝트 주인이면 지금 화면을 표지 · 사진으로 저장할 수 있다 */
  ownerProjectId?: string | null;
  initialShot?: string;
  /** 불러오는 동안 · 실패했을 때 뒤에 흐리게 깔리는 사진 */
  poster?: string | null;
  /** 불러오기 취소 · "View photos" · 툴바의 닫기 */
  onExit?: () => void;
  api?: Ref<StageApi | null>;
  /** 핀을 열고 닫을 때 (토론 패널이 같은 스레드를 연다) */
  onPinOpen?: (n: number | null) => void;
  /** 핀 말풍선의 답글 수 (commentId → 수) */
  replies?: Record<string, number>;
  /** 지금 버전이라고 믿고 단다 — 그 사이 새 버전이 나오면 "The model changed"로 알려 준다 */
  isCurrent?: boolean;
  /** 공유한 시점 (?view=) */
  initialView?: string;
  /** 주인이 정한 처음 시점 (05-06). 모델에 맞지 않으면 쓰지 않는다 */
  defaultView?: CameraState | null;
  /** 처음부터 댓글 모드로 (?attach=1) */
  startInComment?: boolean;
  /** 이 부품을 골라 가운데로 (부품 표의 "Show in 3D" → ?part=<id>) */
  initialPart?: string;
  /** 주인이 켠 천천히 돌기 (S1 · SHW-07). 동작 줄이기 설정 · 공유한 시점 · 핀으로 열면 돌지 않고, 보는 사람은 늘 멈출 수 있다 */
  autoRotate?: boolean;
  /** 돌기 빠르기 · 배경 (D1 WE02). 밝은 배경은 지금 무대 그대로 */
  rotateSpeed?: 'slow' | 'medium' | 'fast';
  background?: 'studio_light' | 'studio_dark' | 'transparent';
  /** 작품 주인이 정한 방문자용 테두리 (VE05). 이 기기에서 고른 것이 이긴다. 없으면 얇게 */
  edges?: EdgeMode;
};
const STAGE_BG = { studio_light: undefined, studio_dark: '#1c1b19', transparent: 'transparent' } as const;

// 아래 영어 문구는 그릴 때 t()로 옮긴다
const BALANCE = { stable: 'Stands on its own', marginal: 'Barely balances', unstable: 'Tips over' } as const;
const MODES: [StageMode, string, typeof Rotate3d][] = [['rotate', 'Rotate', Rotate3d], ['select', 'Select', MousePointer2], ['comment', 'Comment', MessageSquarePlus]];
const HINT: Record<StageMode, string> = { rotate: 'Drag to rotate · Click a brick to comment', select: 'Click a part to see what it is', comment: 'Drag to rotate · Click a brick to pin your comment' };
const COACH_KEY = 'lefa:3d-coach';
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
const encodeView = (c: CameraState) => [...c.position, ...c.target, c.fov].map((v) => Math.round(v * 10) / 10).join(',');
const decodeView = (s?: string): CameraState | null => {
  const n = s?.split(',').map(Number); if (!n || n.length !== 7 || n.some((x) => !Number.isFinite(x))) return null;
  return { position: [n[0]!, n[1]!, n[2]!], target: [n[3]!, n[4]!, n[5]!], fov: n[6]! };
};

/** 댓글을 달 자리: 부품 하나, 또는 부품 id가 없는 모델의 표면 점 */
type Spot = { kind: 'part'; hit: Hit } | { kind: 'surface'; point: Vec3 };

export function ModelStage({ revisionId, target, origin, pins, pin, signedIn, canAnnotate: canAnnotateProp, outdated, initialPose, step, hotIds, ownerProjectId, initialShot, poster, onExit, api, onPinOpen, replies, isCurrent, initialView, defaultView, startInComment, initialPart, autoRotate, rotateSpeed = 'medium', background = 'studio_light', edges: ownerEdges }: Props) {
  const readOnly = step !== undefined;
  const canAnnotate = canAnnotateProp && !readOnly;
  const host = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const viewer = useRef<ModelViewer | null>(null);
  const [pkg, setPkg] = useState<Pkg | null>(null);
  const [progress, setProgress] = useState(0);
  const [bytes, setBytes] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<ScreenPin[]>([]);
  const [hit, setHit] = useState<Hit | null>(null);
  const [activePin, setActivePin] = useState<number | null>(null);
  const [hoverPin, setHoverPin] = useState<number | null>(null);
  const [flashPin, setFlashPin] = useState<number | null>(null);
  const [showPins, setShowPins] = useState(true);
  const [mode, setModeState] = useState<StageMode>('rotate');
  const [coach, setCoach] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [spotShot, setSpotShot] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [poseId, setPoseId] = useState<string>(initialPose ?? '');
  const [joints, setJoints] = useState<Record<string, Vec3>>({});
  // 포즈는 Litor에서 만든 것만 고른다 (05-09) — 웹에서 관절을 움직이는 편집은 없다
  const [panel, setPanel] = useState<'tour' | 'info' | null>(null);
  const [shot, setShot] = useState(0);
  const [showDiff, setShowDiff] = useState(false);
  const [showLinks, setShowLinks] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const spin = useCallback((on: boolean) => { if (viewer.current) viewer.current.autoRotate = on; setSpinning(on); }, []);
  const { toast } = useToast(); const t = useT();
  const prompt = useLoginPrompt();
  const base = `/api/revisions/${revisionId}`;
  // 테두리 (Edges · VE01 · VE02): 이 기기에서 고른 단계 → 주인 기본값 → 얇게. 아주 큰 모델은 처음에 끄고 "Turn on anyway"를 보여 준다
  const edgeChoice = useEdgeChoice(ownerEdges);
  const [heavy, setHeavy] = useState(false); const [forced, setForced] = useState(false);
  const edgesShown = shownEdges(edgeChoice.mode, heavy, forced || edgeChoice.picked);
  // 품질 (R5): ?quality= → 이 기기에서 고른 것(lefa:quality) → 기기 · 모델. 보기 옵션에서 고르면 바로 바뀐다 — data-quality로 QA · E2E가 본다
  const quality = useViewerQuality();

  // 불러오기 (Try again이면 attempt가 바뀌어 다시 읽는다)
  useEffect(() => {
    let cancelled = false; let v: ModelViewer | null = null;
    setError(null); setPkg(null); setProgress(0);
    (async () => {
      try {
        const get = async (f: string, optional = false) => { const r = await fetch(`${base}/${f}`); if (!r.ok) { if (optional) return null; throw new Error(r.status === 403 ? 'The owner has not shared this 3D model.' : 'Check your connection and try again.'); } return r.json(); };
        const manifest = (await get('manifest.json')) as Manifest;
        if (!cancelled) setBytes(manifest.files.find((f) => f.path === 'model.glb')?.bytes ?? null);
        const has = (p: string) => manifest.files.some((f) => f.path === p);
        const opt = (f: string) => (has(f) ? get(f, true) : null);
        const [parts, rig, poses, connections, shots, analysis, diff] = await Promise.all([get('parts.json') as Promise<PartsFile>, opt('rig.json'), opt('poses.json'), opt('connections.json'), opt('shots.json'), opt('analysis.json'), opt('revision.json')]);
        if (cancelled || !host.current) return;
        const { ModelViewer } = await import('@lefa/viewer');
        v = new ModelViewer(host.current);
        viewer.current = v;
        v.onFrame = (p) => setScreen(p);
        // 선 형상은 모델을 먼저 보여 준 뒤에 만든다 (아래 효과 — Gingerbread 1,461부품에서 0.2초쯤)
        setHeavy(isHeavyModel(manifest.counts.triangles)); quality.setHeavy(isHeavyModel(manifest.counts.triangles));
        await v.load(`${base}/model.glb`, manifest, parts, rig, (f) => !cancelled && setProgress(f), analysis?.visibility?.instances ?? null);
        if (cancelled) return;
        if (defaultView) v.setHome(defaultView); // 맞지 않으면 모델 크기로 정한 시점이 그대로
        const view = decodeView(initialView); if (view) v.setCamera(view); else v.resetCamera(0);
        // 처음 열 때만 돈다: 정한 곳(시점 · 핀 · 부품 · 투어 · 댓글 · 단계)으로 열었거나 동작 줄이기를 켰으면 가만히
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || !!(view || pin || initialShot || initialPart || startInComment) || step !== undefined;
        v.rotateSpeed = rotateSpeed;
        if (autoRotate && !calm) { v.autoRotate = true; setSpinning(true); } else setSpinning(false);
        setPkg({ manifest, parts, rig, poses, connections, shots, analysis, diff });
      } catch (e) { if (!cancelled) { const m = (e as Error).message; setError(m === 'The owner has not shared this 3D model.' ? m : 'Check your connection and try again.'); } }
    })();
    return () => { cancelled = true; v?.dispose(); viewer.current = null; };
  }, [base, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (pkg) viewer.current?.setEdges(edgesShown.mode); }, [pkg, edgesShown.mode]);
  useEffect(() => { if (pkg) viewer.current?.setQuality(quality.effective); }, [pkg, quality.effective]);
  useEffect(() => { if (viewer.current) viewer.current.pins = showPins ? pins.map((p) => ({ number: p.number, partId: p.partId, localPoint: p.localPoint, status: p.status })) : []; }, [pins, showPins, pkg]);
  // 시점은 모델을 불러왔을 때만 맞춘다 — 댓글을 고쳐 목록이 새로 와도 보던 시점은 그대로
  useEffect(() => { if (viewer.current && pkg && !initialView) viewer.current.resetCamera(0); }, [pkg]); // eslint-disable-line react-hooks/exhaustive-deps

  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const setMode = useCallback((m: StageMode) => {
    setModeState(m); setHover(null); setSpot(null); setComposing(false);
    if (m !== 'comment') setReplyTo(null);
    if (m === 'comment') { setHit(null); setActivePin(null); viewer.current?.select(null); try { if (!localStorage.getItem(COACH_KEY)) setCoach(true); } catch {} }
  }, []);
  const closeCoach = () => { setCoach(false); try { localStorage.setItem(COACH_KEY, '1'); } catch {} };

  const applyPose = useCallback((j: Record<string, Vec3>) => { setJoints(j); viewer.current?.setPose(j); }, []);
  const openPin = useCallback((n: number) => {
    const p = pins.find((x) => x.number === n); const v = viewer.current;
    if (!p || !v) return;
    setActivePin(n); setComposing(false); setSpot(null);
    if (p.pose?.joints) applyPose(p.pose.joints); else if (p.pose?.poseId) { const po = pkg?.poses?.poses.find((x) => x.id === p.pose!.poseId); if (po) { setPoseId(po.id); applyPose(po.joints as Record<string, Vec3>); } }
    v.setCamera(p.camera as CameraState, 600);
    v.select(p.partId || null);
    setHit(null);
    onPinOpen?.(n);
    document.getElementById(`c-${p.commentId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [pins, pkg, applyPose, onPinOpen]);

  const startComment = useCallback((reply?: ReplyTarget) => {
    if (!signedIn) { prompt('pin a comment'); return; }
    if (!canAnnotate) { toast({ title: t('3D comments are turned off for this model.') }); return; }
    setMode('comment'); setReplyTo(reply ?? null);
  }, [signedIn, canAnnotate, prompt, toast, setMode, t]);
  useImperativeHandle(api, () => ({ openPin, startComment, setMode }), [openPin, startComment, setMode]);
  useEffect(() => { if (pkg && startInComment && canAnnotate) setMode('comment'); }, [pkg, startInComment, canAnnotate, setMode]);

  // 단계 모드면 이번 단계의 새 부품은 제 색 + 테두리, 앞 단계까지 쌓인 부분은 흐리게 (10-03)
  useEffect(() => { if (pkg) viewer.current?.setStep(step ?? null, step !== undefined); }, [pkg, step]);
  const hotKey = hotIds?.join(',') ?? '';
  useEffect(() => { if (pkg) viewer.current?.setHot(step !== undefined && hotIds ? hotIds : []); }, [pkg, step, hotKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // 버전 비교 · 연결 보기 — 부품에 색을 입힌다
  const neighbours = hit && pkg?.connections ? pkg.connections.edges.filter((e) => e.a === hit.id || e.b === hit.id) : [];
  useEffect(() => {
    const v = viewer.current; if (!v || !pkg) return;
    const tints = new Map<string, string>();
    if (showDiff && pkg.diff) {
      for (const id of pkg.diff.added) tints.set(id, '#3fb950');
      for (const id of pkg.diff.replaced) tints.set(id, '#3fb950');
      for (const id of pkg.diff.moved) tints.set(id, '#4c8dff');
      for (const id of pkg.diff.recolored) tints.set(id, '#e3b341');
    }
    if (showLinks && hit) for (const e of neighbours) tints.set(e.a === hit.id ? e.b : e.a, '#4c8dff');
    v.setTints(tints);
  }, [pkg, showDiff, showLinks, hit, neighbours.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const goShot = useCallback((i: number) => {
    const s = pkg?.shots?.shots[i]; const v = viewer.current;
    if (!s || !v) return;
    setShot(i);
    const po = s.pose ? pkg!.poses?.poses.find((x) => x.id === s.pose) : null;
    if (po) { setPoseId(po.id); applyPose(po.joints as Record<string, Vec3>); }
    v.setCamera({ position: s.camera.position as Vec3, target: s.camera.target as Vec3, fov: s.camera.fov }, 700);
    if (s.focus?.length) v.select(s.focus[0]!); else v.select(null);
  }, [pkg, applyPose]);
  useEffect(() => {
    if (!pkg?.shots || !initialShot) return;
    const i = pkg.shots.shots.findIndex((x) => x.id === initialShot); if (i >= 0) { setPanel('tour'); goShot(i); }
  }, [pkg, initialShot, goShot]);

  const snapshot = async (asCover: boolean) => {
    const v = viewer.current; if (!v || !ownerProjectId) return;
    v.select(null); setHit(null);
    const r = await saveSnapshot(ownerProjectId, v.snapshot(), asCover);
    toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' });
  };
  const changes = pkg?.diff && pkg.diff.parent_hash ? pkg.diff.added.length + pkg.diff.moved.length + pkg.diff.recolored.length + pkg.diff.replaced.length + pkg.diff.removed.length : 0;
  const balance = pkg?.analysis ? (poseId && pkg.poses?.poses.find((x) => x.id === poseId)?.analysis) || pkg.analysis.balance || null : null;

  // 링크로 들어온 핀
  // 주소의 핀은 모델을 불러왔을 때 한 번만 연다 — 댓글 목록이 새로 와도(핀을 달거나 고친 뒤) 다른 핀을 보고 있으면 그대로 둔다
  const openedPin = useRef<string | null>(null);
  useEffect(() => { const k = `${revisionId}:${pin}`; if (pkg && pin && openedPin.current !== k) { openedPin.current = k; openPin(pin); } }, [pkg, pin, openPin, revisionId]);
  useEffect(() => {
    if (!pkg?.poses || !initialPose) return;
    const po = pkg.poses.poses.find((x) => x.id === initialPose); if (po) applyPose(po.joints as Record<string, Vec3>);
  }, [pkg, initialPose, applyPose]);
  // 부품 표에서 온 부품: 고르고 가운데로
  useEffect(() => {
    const v = viewer.current; if (!pkg || !v || !initialPart) return;
    const index = pkg.parts.instances.findIndex((x) => x.id === initialPart); if (index < 0) return;
    v.select(initialPart); v.focus(initialPart, 600);
    setHit({ index, id: initialPart, localPoint: [0, 0, 0], localNormal: null, world: [0, 0, 0] });
  }, [pkg, initialPart]);
  // 방금 단 핀을 잠깐 강조
  useEffect(() => { if (flashPin === null) return; const timer = setTimeout(() => setFlashPin(null), 2400); return () => clearTimeout(timer); }, [flashPin]);

  // esc: 댓글 모드에서 나간다
  useEffect(() => {
    if (mode !== 'comment') return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !composing) setMode('rotate'); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [mode, composing, setMode]);

  // 클릭(드래그 말고)으로 부품 고르기
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => { down.current = { x: e.clientX, y: e.clientY, t: performance.now() }; };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = down.current; down.current = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || performance.now() - d.t > 500 || !viewer.current) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const h = viewer.current.pick(x, y);
    if (mode === 'comment') {
      // 부품을 고르면 그 부품에, 부품 id가 없는 모델이면 표면 점에
      const s: Spot | null = h ? { kind: 'part', hit: h } : (() => { const pt = viewer.current!.pickSurface(x, y); return pt ? { kind: 'surface', point: pt } as const : null; })();
      if (!s) return;
      viewer.current.select(h?.id ?? null);
      setHover(null); setSpot(s); setComposing(false);
      try { setSpotShot(viewer.current.snapshot()); } catch { setSpotShot(null); }
      return;
    }
    viewer.current.select(h?.id ?? null);
    setHit(h); setActivePin(null); setComposing(false); setShowLinks(false); onPinOpen?.(null);
  };
  // 고를 부품을 점선으로 (Select · Comment 모드)
  const onPointerMove = (e: React.PointerEvent) => {
    if (mode === 'rotate' || spot || e.buttons || !viewer.current) { if (hover) setHover(null); return; }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const h = viewer.current.pick(e.clientX - r.left, e.clientY - r.top);
    const rect = h ? viewer.current.screenRect(h.id) : null;
    setHover(rect && rect.w < r.width * 0.9 ? rect : null);
  };

  useEffect(() => {
    const f = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  const labelOf = (h: Hit) => {
    if (!pkg) return null;
    const inst = pkg.parts.instances[h.index]; if (!inst) return null;
    const part = pkg.parts.parts[inst.part]; const color = pkg.parts.colors.find((c) => c.code === inst.color);
    let k = 0, n = 0; pkg.parts.instances.forEach((x, i) => { if (x.part === inst.part) { n++; if (i <= h.index) k++; } });
    return { name: part?.name ?? t('Part'), designation: part?.designation ?? '', color: color?.name ?? '', rgb: color?.rgb ?? '#888', alpha: color?.alpha ?? 1, k, n };
  };
  const inst = hit && pkg ? pkg.parts.instances[hit.index] : null;
  const part = inst && pkg ? pkg.parts.parts[inst.part] : null;
  const color = inst && pkg ? pkg.parts.colors.find((c) => c.code === inst.color) : null;
  const active = activePin !== null ? pins.find((p) => p.number === activePin) : null;
  const hovered = hoverPin !== null ? pins.find((p) => p.number === hoverPin) : null;
  const hoveredScreen = hovered ? screen.find((s) => s.number === hovered.number) : null;
  const spotLabel = spot?.kind === 'part' ? labelOf(spot.hit) : null;

  const linkFor = (n: number) => `${location.origin}${origin ? `/posts/${origin.postId}?mode=3d&pin=${n}` : target.kind === 'post' ? `/posts/${target.id}?mode=3d&pin=${n}` : `/projects/${target.id}?tab=3d&pin=${n}`}`;
  const send = async (body: string, at: Spot, expectCurrent: boolean): Promise<AnnotationResult> => {
    const v = viewer.current!; const cam = v.getCamera();
    const pose = Object.keys(joints).length ? (poseId ? { poseId } : { joints }) : null;
    try {
      return at.kind === 'part'
        ? await addAnnotation({ target, originPostId: origin?.postId ?? null, revisionId, body, partId: at.hit.id, localPoint: at.hit.localPoint, localNormal: at.hit.localNormal, camera: cam, pose, expectCurrent, parentId: replyTo?.commentId ?? null })
        : await addAnnotation({ target, originPostId: origin?.postId ?? null, revisionId, body, partId: null, localPoint: at.point, localNormal: null, camera: cam, pose, expectCurrent, parentId: replyTo?.commentId ?? null });
    } catch { return { ok: false, error: 'Connection lost' }; }
  };
  const pinned = (n: number) => {
    const url = linkFor(n);
    toast({ title: t('Comment pinned'), description: url.replace(location.origin, '…'), tone: 'success', action: { label: t('Copy link'), onClick: () => { void navigator.clipboard?.writeText(url); } } });
    setFlashPin(n); setSpot(null); setComposing(false); setHit(null); setModeState('rotate'); setReplyTo(null); viewer.current?.select(null);
  };
  const shareView = async () => {
    const v = viewer.current; if (!v) return;
    const u = new URL(location.href); u.searchParams.set('view', encodeView(v.getCamera())); u.searchParams.delete('pin');
    try { await navigator.clipboard.writeText(u.toString()); toast({ title: t('Link to this view copied') }); } catch { toast({ title: t('Could not copy the link'), tone: 'danger' }); }
  };
  const resetAll = () => { const v = viewer.current; if (!v) return; setPoseId(''); applyPose({}); v.select(null); setHit(null); setActivePin(null); v.resetCamera(); };

  // 무엇이든 만지면 멈춘다 (돌기 단추 말고) — 핀 · 투어 · 정보 · 댓글 모드로 바뀌어도
  useEffect(() => { if (activePin !== null || mode !== 'rotate' || panel || hit) spin(false); }, [activePin, mode, panel, hit, spin]);
  const stopOnTouch = (e: React.SyntheticEvent) => { if (spinning && !(e.target as Element).closest?.('[data-spin]')) spin(false); };

  const loadingOrFailed = !pkg;
  return (
    <div ref={wrap} className="lf-stage" data-fullscreen={fullscreen || undefined} data-mode={mode} data-bg={background} data-edges={pkg ? edgesShown.mode : undefined} data-quality={pkg ? quality.effective : undefined} style={STAGE_BG[background] ? { background: STAGE_BG[background] } : undefined} onPointerDownCapture={stopOnTouch} onKeyDownCapture={stopOnTouch}>
      <div ref={host} className="lf-stage__canvas" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerMove={onPointerMove} onPointerLeave={() => setHover(null)}
        aria-label={t('3D model. Drag to rotate, scroll to zoom, click a part to inspect it.')} role="img" />

      {loadingOrFailed && (
        <div className="lf-stage__veil" data-state={error ? 'failed' : 'loading'}>
          {poster && <img src={poster} alt="" className="lf-stage__poster" />}
          {!error ? (
            <div className="lf-stage__load" role="status">
              <Loader2 size={22} className="lf-spin" aria-hidden />
              <span>{t('Loading 3D model')}{bytes ? ` · ${mb(bytes)}` : '…'}</span>
              <Progress value={Math.round(progress * 100)} label={t('Loading')} style={{ width: 220 }} />
              {onExit && <button type="button" className="lf-textbtn" onClick={onExit}>{t('Cancel')}</button>}
            </div>
          ) : (
            <div className="lf-stage__fail" role="alert">
              <AlertTriangle size={20} className="lf-stage__fail-icon" aria-hidden />
              <b>{t('Couldn’t load the 3D model')}</b>
              <span className="lf-caption">{t(error ?? '')}</span>
              <div className="lf-row" style={{ gap: 8 }}>
                {onExit && <Button variant="ghost" size="sm" onClick={onExit}>{t('View photos')}</Button>}
                <Button variant="secondary" size="sm" leadingIcon={<RotateCcw size={14} />} onClick={() => setAttempt((a) => a + 1)}>{t('Try again')}</Button>
              </div>
            </div>
          )}
        </div>
      )}

      {hover && <div className="lf-stage__hover" style={{ left: hover.x - 4, top: hover.y - 4, width: hover.w + 8, height: hover.h + 8 }} aria-hidden />}

      {pkg && showPins && screen.filter((p) => p.visible).map((p) => (
        <button key={p.number} type="button" className="lf-pin" data-status={p.status} data-behind={p.behind || undefined} data-active={activePin === p.number || undefined} data-flash={flashPin === p.number || undefined}
          style={{ left: p.x, top: p.y }} aria-label={t('Pin {n}', { n: p.number })} onClick={() => openPin(p.number)}
          onPointerEnter={() => setHoverPin(p.number)} onPointerLeave={() => setHoverPin(null)} onFocus={() => setHoverPin(p.number)} onBlur={() => setHoverPin(null)}>{p.status === 'resolved' ? <Check size={12} aria-hidden /> : p.number}</button>
      ))}
      {hovered && hoveredScreen && activePin !== hovered.number && (
        <div className="lf-pin-tip" style={{ left: hoveredScreen.x + 16, top: hoveredScreen.y - 8 }} role="tooltip">
          <span className="lf-caption">#{hovered.number} · {hovered.author}{replies?.[hovered.commentId] ? ` · ${t.plural(replies[hovered.commentId]!, 'reply', 'replies')}` : ''}</span>
          <span className="lf-clamp1">{hovered.body}</span>
        </div>
      )}

      {pkg && !readOnly && (
        <div className="lf-stage__modes" role="radiogroup" aria-label={t('Tool')}>
          {MODES.map(([m, label, I]) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className="lf-stage__mode" data-on={mode === m || undefined}
              onClick={() => (m === 'comment' ? (mode === 'comment' ? setMode('rotate') : startComment()) : setMode(m))}><I size={14} aria-hidden /><span>{t(label)}</span></button>
          ))}
        </div>
      )}
      {pkg && coach && mode === 'comment' && (
        <div className="lf-stage__coach" role="note"><MapPin size={14} aria-hidden /><span>{t('Click any brick to comment on it')}</span><button type="button" className="lf-textbtn" onClick={closeCoach}>{t('Got it')}</button></div>
      )}
      {pkg && !coach && mode === 'comment' && !spot && (
        <div className="lf-stage__coach" role="note"><Scan size={14} aria-hidden /><span>{t('Click a brick to attach your comment')}</span><kbd>esc</kbd><button type="button" className="lf-textbtn" onClick={() => setMode('rotate')}>{t('Cancel')}</button></div>
      )}

      {pkg && edgesShown.autoOff ? (
        <div className="lf-stage__edgesnote" role="status"><Info size={16} aria-hidden /><span>{t('Edges are off because this model is large.')}</span><button type="button" onClick={() => setForced(true)}>{t('Turn on anyway')}</button></div>
      ) : spinning && !fullscreen && <div className="lf-stage__spinchip" role="status"><Rotate3d size={14} aria-hidden /><span>{t('Auto-rotating · drag to take over')}</span></div>}

      {pkg && (
        <div className="lf-stage__bar">
          {!readOnly && pkg.poses && pkg.poses.poses.length > 0 && (
            <NativeSelect aria-label={t('Pose')} value={poseId} style={{ width: 150 }} onChange={(e) => { setPoseId(e.target.value); const po = pkg.poses!.poses.find((x) => x.id === e.target.value); applyPose(po ? po.joints as Record<string, Vec3> : {}); }}>
              <option value="">{t('Rest pose')}</option>
              {pkg.poses.poses.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          )}
          {!readOnly && pkg.shots && pkg.shots.shots.length > 0 && <Tooltip content={t('Guided tour')}><IconButton variant="secondary" background="var(--lf-glass)" selected={panel === 'tour'} icon={<Route size={16} />} aria-label={t('Guided tour')} onClick={() => { const on = panel !== 'tour'; setPanel(on ? 'tour' : null); if (on) goShot(shot); }} /></Tooltip>}
          {!readOnly && changes > 0 && <Tooltip content={t(showDiff ? 'Hide changes' : 'Show what changed in this version')}><IconButton variant="secondary" background="var(--lf-glass)" selected={showDiff} icon={<Diff size={16} />} aria-label={t('Changes')} onClick={() => setShowDiff(!showDiff)} /></Tooltip>}
          {!readOnly && pkg.analysis && <Tooltip content={t('Model info')}><IconButton variant="secondary" background="var(--lf-glass)" selected={panel === 'info'} icon={<Info size={16} />} aria-label={t('Model info')} onClick={() => setPanel(panel === 'info' ? null : 'info')} /></Tooltip>}
          {!readOnly && ownerProjectId && (
            <DropdownMenu aria-label={t('Save view')} width={200} trigger={<IconButton variant="secondary" background="var(--lf-glass)" icon={<Camera size={16} />} aria-label={t('Save view')} />}>
              <MenuItem onClick={() => snapshot(true)}>{t('Save view as cover')}</MenuItem>
              <MenuItem onClick={() => snapshot(false)}>{t('Add view to photos')}</MenuItem>
            </DropdownMenu>
          )}
          {!readOnly && pins.length > 0 && <Tooltip content={t(showPins ? 'Hide pins' : 'Show pins')}><IconButton variant="secondary" background="var(--lf-glass)" selected={showPins} icon={<MapPin size={16} />} aria-label={t('Pins')} onClick={() => setShowPins(!showPins)} /></Tooltip>}
          {autoRotate && <Tooltip content={t(spinning ? 'Stop rotating' : 'Rotate slowly')}><IconButton data-spin variant="secondary" background="var(--lf-glass)" selected={spinning} icon={spinning ? <Pause size={16} /> : <Play size={16} />} aria-label={t('Auto-rotate')} onClick={() => spin(!spinning)} /></Tooltip>}
          <Tooltip content={t(fullscreen ? 'Exit full screen' : 'Full screen')}><IconButton variant="secondary" background="var(--lf-glass)" icon={fullscreen ? <Shrink size={16} /> : <Expand size={16} />} aria-label={t('Full screen')} onClick={() => (fullscreen ? document.exitFullscreen() : wrap.current?.requestFullscreen())} /></Tooltip>
        </div>
      )}

      {pkg && (
        <div className="lf-stage__tools" role="toolbar" aria-label={t('View')}>
          <Tooltip content={t('Reset view')}><IconButton size="sm" variant="ghost" icon={<RotateCcw size={16} />} aria-label={t('Reset view')} onClick={resetAll} /></Tooltip>
          <Tooltip content={t('Zoom out')}><IconButton size="sm" variant="ghost" icon={<Minus size={16} />} aria-label={t('Zoom out')} onClick={() => viewer.current?.zoomBy(1.25)} /></Tooltip>
          <Tooltip content={t('Zoom in')}><IconButton size="sm" variant="ghost" icon={<Plus size={16} />} aria-label={t('Zoom in')} onClick={() => viewer.current?.zoomBy(0.8)} /></Tooltip>
          <Tooltip content={t('Fit model')}><IconButton size="sm" variant="ghost" icon={<Scan size={16} />} aria-label={t('Fit model')} onClick={() => viewer.current?.resetCamera()} /></Tooltip>
          <EdgesControl value={edgeChoice.mode} onChange={edgeChoice.choose} note={ownerNote(ownerEdges)} autoOff={edgesShown.autoOff} onTurnOn={() => setForced(true)} within={wrap}
            quality={{ choice: quality.choice, effective: quality.effective, onChange: quality.choose }} />
          {onExit && <Tooltip content={t('Close 3D')}><IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Close 3D')} onClick={onExit} /></Tooltip>}
          <span className="lf-stage__tools-sep" />
          <Button variant="ghost" size="sm" leadingIcon={<Share2 size={14} />} onClick={shareView}>{t('Share view')}</Button>
        </div>
      )}
      {pkg && !readOnly && <div className="lf-stage__hint">{t(HINT[mode])}</div>}
      {pkg && <div className="lf-stage__meta">{t.plural(pkg.manifest.counts.instances, 'part')} · {t('{n} unique', { n: t.num(pkg.manifest.counts.unique_parts) })}{balance ? ` · ${t(BALANCE[balance.grade])}` : ''}</div>}

      {showDiff && pkg?.diff && (
        <div className="lf-stage__legend" aria-label={t('Changes since the last version')}>
          <span><i style={{ background: '#3fb950' }} />{t('{n} added', { n: pkg.diff.added.length + pkg.diff.replaced.length })}</span>
          <span><i style={{ background: '#4c8dff' }} />{t('{n} moved', { n: pkg.diff.moved.length })}</span>
          <span><i style={{ background: '#e3b341' }} />{t('{n} recoloured', { n: pkg.diff.recolored.length })}</span>
          {pkg.diff.removed.length > 0 && <span className="lf-caption">{t('{n} removed', { n: pkg.diff.removed.length })}</span>}
        </div>
      )}
      {panel === 'tour' && pkg?.shots && pkg.shots.shots[shot] && (
        <div className="lf-tour" role="region" aria-label={t('Guided tour')}>
          <IconButton size="sm" icon={<ChevronLeft size={16} />} aria-label={t('Previous')} disabled={shot === 0} onClick={() => goShot(shot - 1)} />
          <div className="lf-grow" style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>{pkg.shots.shots[shot]!.name} <span className="lf-caption">{shot + 1} / {pkg.shots.shots.length}</span></div>
            {pkg.shots.shots[shot]!.note && <div className="lf-caption lf-clamp2">{pkg.shots.shots[shot]!.note}</div>}
          </div>
          <IconButton size="sm" icon={<ChevronRight size={16} />} aria-label={t('Next')} disabled={shot >= pkg.shots.shots.length - 1} onClick={() => goShot(shot + 1)} />
        </div>
      )}
      {panel === 'info' && pkg?.analysis && (
        <div className="lf-inspector" role="dialog" aria-label={t('Model info')} style={{ left: 'auto', right: 12 }}>
          <IconButton className="lf-inspector__close" size="sm" icon={<X size={16} />} aria-label={t('Close')} onClick={() => setPanel(null)} />
          <b style={{ fontSize: 14, fontWeight: 500 }}>{t('Model info')}</b>
          <dl className="lf-facts">
            <dt>{t('Weight')}</dt><dd>{pkg.analysis.estimate ? '≈ ' : ''}{pkg.analysis.weight_g >= 1000 ? `${(pkg.analysis.weight_g / 1000).toFixed(2)} kg` : `${Math.round(pkg.analysis.weight_g)} g`}</dd>
            <dt>{t('Size')}</dt><dd>{(() => { const b = pkg.manifest.model.bounds; return b.max.map((v, i) => Math.round((v - b.min[i]!) / 10)).join(' × ') + ' cm'; })()}</dd>
            {balance && <><dt>{t('Balance')}{poseId ? ` (${t('this pose')})` : ''}</dt><dd><Tag color={balance.grade === 'stable' ? 'success' : balance.grade === 'marginal' ? 'warning' : 'danger'} dot>{t(BALANCE[balance.grade])}</Tag></dd></>}
          </dl>
          {!balance && <p className="lf-caption">{t('No balance check for this model.')}</p>}
          {pkg.analysis.joint_loads && pkg.analysis.joint_loads.length > 0 && (
            <>
              <b style={{ fontSize: 12, fontWeight: 500 }}>{t('Busiest joints')}</b>
              {[...pkg.analysis.joint_loads].sort((a, b) => b.torque_nm - a.torque_nm).slice(0, 5).map((j) => (
                <div key={j.key} className="lf-row lf-caption" style={{ justifyContent: 'space-between' }}><span>{t('Joint {key}', { key: j.key })}</span><Tag color={j.load === 'high' ? 'danger' : j.load === 'moderate' ? 'warning' : 'neutral'}>{t.ctx(j.load, 'load')}</Tag></div>
              ))}
            </>
          )}
          {pkg.analysis.estimate && <p className="lf-caption">{pkg.analysis.unweighed?.length ? t('Weights are estimated from part sizes; {n} parts had no weight.', { n: pkg.analysis.unweighed.length }) : t('Weights are estimated from part sizes.')}</p>}
        </div>
      )}
      {outdated && <div className="lf-stage__notice">{t('Older version.')} <Link href={outdated.latestHref}>{t('See the latest')}</Link></div>}

      {/* 댓글 모드: 자리 확인 → 쓰기 */}
      {spot && (
        <div className="lf-inspector lf-pinflow" role="dialog" aria-label={t(composing ? 'Write a 3D comment' : 'Attach here')}>
          <IconButton className="lf-inspector__close" size="sm" icon={<X size={16} />} aria-label={t('Close')} onClick={() => { setSpot(null); setComposing(false); viewer.current?.select(null); }} />
          {replyTo && <ReplyChip r={replyTo} onClear={() => setReplyTo(null)} />}
          <SpotChip label={spotLabel} surface={spot.kind === 'surface'} />
          {!composing ? (
            <>
              {spotShot && <div className="lf-pinflow__shot"><img src={spotShot} alt="" /><span className="lf-caption">{t('This camera view is saved with the pin')}</span></div>}
              <div className="lf-row" style={{ justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="sm" onClick={() => { setSpot(null); viewer.current?.select(null); }}>{t('Choose again')}</Button>
                <Button variant="primary" size="sm" onClick={() => setComposing(true)}>{t('Comment here')}</Button>
              </div>
            </>
          ) : (
            <>
              {/* 어디에 달리는지: 3D 댓글은 늘 프로젝트(모델)에 모인다 */}
              <p className="lf-caption lf-pinflow__where"><Box size={12} aria-hidden /> {origin ? t('Goes on the work “{title}” — everyone sees it there and on its posts', { title: origin.projectTitle }) : t('Goes on this work’s model — it shows here and on its posts')}</p>
              <PinComposer latestHref={outdated?.latestHref} onCancel={() => { setComposing(false); setSpot(null); viewer.current?.select(null); }}
                onSubmit={(b, expect) => send(b, spot, expect ?? !!isCurrent)} onDone={pinned} />
            </>
          )}
        </div>
      )}

      {!spot && (inst || active) && (
        <div className="lf-inspector" role="dialog" aria-label={active ? t('Pin {n}', { n: active.number }) : t('Part')}>
          <IconButton className="lf-inspector__close" size="sm" icon={<X size={16} />} aria-label={t('Close')} onClick={() => { setHit(null); setActivePin(null); setComposing(false); viewer.current?.select(null); onPinOpen?.(null); }} />
          {active && !inst ? (
            <>
              {active.replyTo && <ReplyChip r={active.replyTo} />}
              <div className="lf-row" style={{ gap: 8 }}><span className="lf-pin lf-pin--static" data-status={active.status}>{active.number}</span><b style={{ fontSize: 14, fontWeight: 500 }}>{active.author}</b>{active.edited && <span className="lf-caption">· {t('edited')}</span>}</div>
              <PinBody key={active.commentId} pin={active} />
              {active.status === 'needs_review' && <p className="lf-caption">{t('The part moved or changed in this version. The author should check this pin.')}</p>}
            </>
          ) : part && inst && hit && (
            <>
              <div className="lf-row" style={{ gap: 12, alignItems: 'flex-start' }}>
                <span className="lf-swatch" style={{ background: color?.rgb ?? '#888', opacity: color?.alpha ?? 1 }} />
                <div className="lf-grow" style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>{part.name}</div>
                  <div className="lf-caption">{[part.designation && `#${part.designation}`, color?.name].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              <div className="lf-caption">{t('{n} of this part in the model', { n: viewer.current?.sameParts(inst.id) ?? 1 })}{part.category ? ` · ${part.category}` : ''}</div>
              {pkg?.connections && (
                neighbours.length > 0
                  ? <button type="button" className="lf-textbtn lf-row" style={{ gap: 6, marginTop: 0 }} aria-pressed={showLinks} onClick={() => setShowLinks(!showLinks)}>
                      <Link2 size={14} />{t(showLinks ? (neighbours.length === 1 ? 'Hide {n} connected part' : 'Hide {n} connected parts') : (neighbours.length === 1 ? 'Show {n} connected part' : 'Show {n} connected parts'), { n: neighbours.length })} <span className="lf-muted">({[...new Set(neighbours.map((e) => e.kind))].join(', ')})</span>
                    </button>
                  : <span className="lf-caption">{t('Not connected to anything — it may be floating.')}</span>
              )}
              {composing
                ? <PinComposer latestHref={outdated?.latestHref} onCancel={() => setComposing(false)} onSubmit={(b, expect) => send(b, { kind: 'part', hit }, expect ?? !!isCurrent)} onDone={pinned} />
                : (
                  <div className="lf-row">
                    <Button variant="secondary" size="sm" leadingIcon={<Crosshair size={16} />} onClick={() => viewer.current?.focus(inst.id)}>{t('Focus')}</Button>
                    {canAnnotate && <Button variant="primary" size="sm" leadingIcon={<MessageSquarePlus size={16} />} onClick={() => setComposing(true)}>{t('Comment here')}</Button>}
                  </div>
                )}
              {!signedIn && !canAnnotate && <LoginHint />}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** "Replying to #3 · brickmaster" (05-08, Figma P04): 이 핀이 어느 스레드에 답하는지 */
function ReplyChip({ r, onClear }: { r: { number: number | null; author: string }; onClear?: () => void }) {
  const t = useT();
  return (
    <span className="lf-replyto">
      <MessageSquareReply size={13} aria-hidden />{t('Replying to {target}', { target: `${r.number !== null ? `#${r.number} · ` : ''}${r.author}` })}
      {onClear && <button type="button" aria-label={t('Don’t reply, pin a new comment')} onClick={onClear}><X size={12} /></button>}
    </span>
  );
}

/** 열린 핀의 글. 쓴 사람이면 3D 화면 안에서 바로 고친다 (05-08) — 고친 뒤에는 "edited"가 붙는다 */
function PinBody({ pin }: { pin: StagePin }) {
  const router = useRouter(); const { toast } = useToast(); const t = useT();
  const [editing, setEditing] = useState(false); const [body, setBody] = useState(pin.body); const [pending, setPending] = useState(false);
  if (!editing) return (
    <>
      <p style={{ fontSize: 14, lineHeight: '20px' }}>{pin.body}</p>
      {pin.mine && <div className="lf-row"><Button size="sm" variant="ghost" leadingIcon={<Pencil size={14} />} onClick={() => { setBody(pin.body); setEditing(true); }}>{t('Edit')}</Button></div>}
    </>
  );
  const save = async () => {
    setPending(true); const r = await editComment(pin.commentId, body); setPending(false);
    if (!r.ok) { toast({ title: r.error ? t(r.error) : t('Could not save'), tone: 'danger' }); return; }
    setEditing(false); router.refresh();
  };
  return (
    <div className="lf-composer">
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} aria-label={t('Edit comment')} rows={3} autoFocus maxLength={4000}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) void save(); }} />
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}>
        <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>{t('Cancel')}</Button>
        <Button variant="primary" size="sm" loading={pending} disabled={!body.trim() || body.trim() === pin.body} onClick={save}>{t('Save')}</Button>
      </div>
    </div>
  );
}

function SpotChip({ label, surface }: { label: { name: string; designation: string; color: string; rgb: string; alpha: number; k: number; n: number } | null; surface: boolean }) {
  const t = useT();
  if (surface || !label) return (
    <div className="lf-spotchip"><Scan size={16} className="lf-muted" aria-hidden /><div><div style={{ fontSize: 13, fontWeight: 500 }}>{t('Spot on the model')}</div><div className="lf-caption">{t('No part ID in this model')}</div></div></div>
  );
  return (
    <div className="lf-spotchip">
      <span className="lf-swatch" style={{ background: label.rgb, opacity: label.alpha }} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 500 }}>{label.name}{label.color ? ` · ${label.color}` : ''}</div>
        <div className="lf-caption">{[label.designation, t('instance {k} of {n}', { k: label.k, n: label.n })].filter(Boolean).join(' · ')}</div>
      </div>
    </div>
  );
}

function LoginHint() {
  const prompt = useLoginPrompt(); const t = useT();
  return <button type="button" className="lf-textbtn" onClick={() => prompt('pin a comment')}>{t('Log in to pin a comment to this part')}</button>;
}

/** 3D 댓글 쓰기. 실패해도(권한 · 새 버전 · 연결 끊김) 글은 남기고 다시 해 볼 수 있다 */
function PinComposer({ onSubmit, onCancel, onDone, latestHref }: { onSubmit: (b: string, expectCurrent?: boolean) => Promise<AnnotationResult>; onCancel: () => void; onDone: (n: number) => void; latestHref?: string }) {
  const [body, setBody] = useState(''); const [pending, setPending] = useState(false);
  const [err, setErr] = useState<{ message: string; changed?: { number: number } } | null>(null);
  const prompt = useLoginPrompt(); const router = useRouter(); const t = useT();
  const submit = async (expectCurrent?: boolean) => {
    setPending(true);
    const r = await onSubmit(body, expectCurrent);
    setPending(false);
    if (!r.ok) { if (r.needLogin) prompt('pin a comment'); else setErr({ message: r.error ?? t('Could not save'), changed: r.changed }); return; }
    setErr(null); onDone(r.number);
  };
  return (
    <div className="lf-composer">
      {err && (
        <Alert tone="danger" title={t(err.message)}>
          {err.changed ? t('Your text is kept. Post on this version or attach it again on v{n}.', { n: err.changed.number }) : t('Your text is kept. Try again.')}
        </Alert>
      )}
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('What about this part?')} aria-label={t('Comment on this part')} rows={3} autoFocus maxLength={4000}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && body.trim()) void submit(); }} />
      {!err && <p className="lf-caption">{t('Pinned to this part, with the current view and pose.')}</p>}
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}>
        {err?.changed ? (
          <>
            <Button variant="ghost" size="sm" loading={pending} onClick={() => submit(false)}>{t('Post on this version')}</Button>
            <Button variant="secondary" size="sm" leadingIcon={<RotateCcw size={14} />} onClick={() => { void navigator.clipboard?.writeText(body).catch(() => {}); if (latestHref) router.push(`${latestHref}${latestHref.includes('?') ? '&' : '?'}attach=1`); else router.refresh(); }}>{t('Attach again on v{n}', { n: err.changed.number })}</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={onCancel}>{t('Cancel')}</Button>
            <Button variant="primary" size="sm" loading={pending} disabled={!body.trim()} onClick={() => submit()}>{err ? t('Try again') : t.ctx('Post', 'verb')}</Button>
          </>
        )}
      </div>
    </div>
  );
}

