// Media Lab 썸네일 (편집기 D5 — 템플릿 갤러리 · 장면 띠): 사람의 모델로 그린 작은 정지 그림. 브라우저 전용 — 늘 import()로 (three).
// 미리보기 · 내보내기와 같은 그리기(scene-render paintStill = evaluate() + paintFrame)를 쓰고 서버에 아무것도 보내지 않는다 (모델 파일은 미리보기와 같은
// /api/revisions 주소 — 브라우저 캐시). 템플릿 그림은 제목 프레임(titleFrameOf), 장면 그림은 장면 가운데 프레임.
// 모델 뷰어는 모델 버전마다 화면 밖에 하나 — 모든 그림이 같이 쓰고 한 번에 하나씩 그린다. 그리는 일은 동시에 THUMB_CONFIG.concurrency개까지,
// 결과는 메모리 LRU(키 = 모델 버전 · 템플릿 · 비율 · 배경 · 글 …)에 blob URL로. 상태(pending · ready · failed)는 thumbState · subscribeThumbs로 본다
import type { MediaAspect, MediaBackground } from '@api/lib/media-config';
import { THUMB_CONFIG } from '@api/lib/media-editor-config';
import type { Size } from '@api/lib/media-layout';
import {
  buildProjectFromTemplate, modelInfoOf, sceneThumbFrame, setProjectBackground, sortedScenes, steerTrack, titleFrameOf,
  type MediaTemplateSlug, type ModelInfo, type ProjectSnapshot, type TextFormatter,
} from '@api/lib/media-scene';
import { applyStyle, isStyleSlug } from '@api/lib/media-scene/style';
import { applyAtmosphere, applyFeel, setVariant } from '@api/lib/media-scene/look-motion';
import { findTemplate } from '@api/lib/media-scene';
import type { AtmosphereSlug, FeelSlug } from '@api/lib/media-template-v3-config';
import { loadModel } from './model';
import { paintStill, type SceneAsset, type StillModel } from './scene-render';

export type ThumbState = { state: 'pending' } | { state: 'ready'; url: string; ms: number } | { state: 'failed'; error: string };
/** 썸네일을 그릴 모델: 버전(revisionId)이 캐시 키. credit = 샘플 모델의 원작자 표기 (내보내기처럼 늘 그린다) */
export type ThumbModel = { revisionId: string; credit?: string | null };
/** 템플릿 그림의 작품 글 · 연출 (없으면 비운다 — 글자는 숨는다) */
export type ThumbWork = {
  title?: string | null; creator?: string | null; partCount?: number | null; frontYawDeg?: number | null; style?: string | null; hasSteps?: boolean | null;
  /** 사람이 직접 고른 Mood · Feel · Variant (칩을 바꾸면 카드 그림도 바뀐다). 안 골랐으면 비운다 — 템플릿이 추천하는 값이 있으면 그것을 입혀서 그린다 */
  atmosphere?: AtmosphereSlug | null; feel?: FeelSlug | null; variant?: string | null;
};

/** 비율에 맞춘 크기: 짧은 변 = short (16:9 · 180 → 320 × 180, 9:16 → 180 × 320) */
export function thumbSize(aspect: MediaAspect, short: number = THUMB_CONFIG.templateShort): Size {
  const [a, b] = aspect.split(':').map(Number) as [number, number];
  return a >= b ? { width: Math.round((short * a) / b), height: short } : { width: short, height: Math.round((short * b) / a) };
}

// ── 상태 · LRU ──
type Entry = { state: ThumbState; promise: Promise<string> };
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();
const emit = () => { for (const f of listeners) f(); };
/** 그 키의 지금 상태 (요청한 적이 없으면 null) — React useSyncExternalStore(subscribeThumbs, () => thumbState(key)) */
export const thumbState = (key: string): ThumbState | null => cache.get(key)?.state ?? null;
export function subscribeThumbs(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
function touch(key: string): Entry | null {
  const e = cache.get(key); if (!e) return null;
  cache.delete(key); cache.set(key, e); return e;
}
/** 아직 쓸 수 있는 blob URL (revoke하지 않은 것) — 화면이 옛 그림을 들고 있다가 이미 revoke된 주소를 다시 img에 꽂지 않게 (ERR_FILE_NOT_FOUND) */
const live = new Set<string>();
export const thumbUrlAlive = (url: string | null | undefined): url is string => !!url && live.has(url);
function revoke(url: string) { live.delete(url); URL.revokeObjectURL(url); }
/** 화면에 보이는 카드가 쓰는 키 (개수) — 버리지 않는다. 장면 그림처럼 내용이 바뀔 때마다 새 키가 쌓이는 것에 밀려 보이는 카드의 그림이 revoke되지 않게 */
const pins = new Map<string, number>();
export function pinThumb(key: string): () => void {
  pins.set(key, (pins.get(key) ?? 0) + 1);
  return () => { const n = (pins.get(key) ?? 1) - 1; if (n > 0) pins.set(key, n); else pins.delete(key); };
}
function evict() {
  for (const [k, e] of cache) {
    if (cache.size <= THUMB_CONFIG.cacheSize) return;
    if (e.state.state === 'pending' || pins.has(k)) continue;
    if (e.state.state === 'ready') revoke(e.state.url);
    cache.delete(k);
  }
}
/**
 * 뷰어 세대: releaseThumbModels가 올린다. 요청한 세대가 지났으면(편집기를 떠난 뒤 줄에서 차례가 온 일) 그리지 않고 실패로 둔다 —
 * 닫은 뒤에 화면 밖 뷰어를 새로 열지 않게 (실패는 다음 요청이 다시 그린다)
 */
let generation = 0;
const CLOSED = 'The preview models were closed.';
/** 캐시에 있으면 그것, 없으면 make를 줄에 세운다 (make는 요청한 세대를 받아 modelOf에 넘긴다). 실패한 것은 다음 요청에서 다시 그린다 */
function request(key: string, make: (gen: number) => Promise<Blob>): Promise<string> {
  const hit = touch(key);
  if (hit && hit.state.state !== 'failed') return hit.promise;
  const started = performance.now();
  const entry: Entry = { state: { state: 'pending' }, promise: null as never };
  const gen = generation;
  entry.promise = queue(() => (gen === generation ? make(gen) : Promise.reject(new Error(CLOSED)))).then((blob) => {
    const url = URL.createObjectURL(blob);
    if (cache.get(key) === entry) { live.add(url); entry.state = { state: 'ready', url, ms: Math.round(performance.now() - started) }; } else URL.revokeObjectURL(url);
    emit(); return url;
  }, (e: unknown) => {
    entry.state = { state: 'failed', error: e instanceof Error ? e.message : String(e) }; emit(); throw e;
  });
  cache.set(key, entry); evict(); emit();
  return entry.promise;
}

// ── 동시에 둘까지 ──
let active = 0; const waiting: (() => void)[] = [];
async function queue<T>(job: () => Promise<T>): Promise<T> {
  if (active >= THUMB_CONFIG.concurrency) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await job(); } finally { active--; waiting.shift()?.(); }
}

// ── 모델 (버전마다 화면 밖 뷰어 하나, 한 번에 하나씩 그린다) ──
type Held = StillModel & { host: HTMLElement; lock: Promise<unknown>; closed?: boolean };
const models = new Map<string, Promise<Held>>();
function modelOf(revisionId: string, gen: number): Promise<Held> {
  if (gen !== generation) return Promise.reject(new Error(CLOSED));
  let p = models.get(revisionId);
  if (!p) {
    p = (async () => {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-10000px;top:0;width:320px;height:180px;pointer-events:none';
      host.setAttribute('aria-hidden', 'true'); document.body.append(host);
      try {
        const loaded = await loadModel(host, revisionId);
        loaded.viewer.autoRotate = false; loaded.viewer.controls.enabled = false;
        return { loaded, info: modelInfoOf(loaded.bounds, loaded.instances, loaded.extras), host, lock: Promise.resolve() };
      } catch (e) { host.remove(); throw e; }
    })();
    models.set(revisionId, p);
    p.catch(() => models.delete(revisionId));
  }
  return p;
}
/** 같은 뷰어를 쓰는 그림은 차례로 (크기 · 카메라를 그림마다 바꾼다) */
async function withModels<T>(held: Held[], job: () => Promise<T>): Promise<T> {
  const before = Promise.all(held.map((h) => h.lock.catch(() => undefined)));
  // 닫은 뷰어로는 그리지 않는다 (빈 그림이 캐시에 남지 않게 — 실패로 두면 다음 요청이 다시 그린다)
  const run = before.then(() => { if (held.some((h) => h.closed)) throw new Error(CLOSED); return job(); });
  for (const h of held) h.lock = run.catch(() => undefined);
  return run;
}
/** 모델 뷰어를 닫는다 (편집기를 떠날 때). 그린 그림(캐시)은 그대로 */
export async function releaseThumbModels(): Promise<void> {
  builtMemo.clear();
  generation++; // 줄에 서 있던 일은 차례가 와도 그리지 않는다
  const list = [...models.values()]; models.clear();
  for (const p of list) {
    try {
      const m = await p;
      // 기다리는 동안 줄에 더 선 그림까지 끝낸 뒤 닫는다
      for (let l = m.lock; ; l = m.lock) { await l; if (l === m.lock) break; }
      m.closed = true; m.loaded.viewer.renderer.forceContextLoss(); m.loaded.viewer.dispose(); m.host.remove();
    } catch { /* 불러오지 못한 것 */ }
  }
}

/** 한 프레임을 주어진 캔버스에 그린다 (크기는 캔버스가 정한다). 모델 뷰어는 같이 쓰는 것이라 한 번에 하나씩 */
/**
 * 모델 뷰어 하나만 닫는다 (공개 템플릿 화면을 떠날 때 — 편집기의 다른 모델 · 줄에 선 일은 건드리지 않는다). 그린 그림(캐시)은 그대로.
 * 닫기 전에 줄에 서 있던 그리기를 끝낸 뒤 닫는다. 같은 모델을 다시 요청하면 새로 불러온다
 */
export async function releaseThumbModel(revisionId: string): Promise<void> {
  const p = models.get(revisionId); if (!p) return;
  models.delete(revisionId);
  for (const k of [...builtMemo.keys()]) if (k.startsWith(`tpl|${revisionId}|`)) builtMemo.delete(k);
  try {
    const m = await p;
    for (let l = m.lock; ; l = m.lock) { await l; if (l === m.lock) break; }
    m.closed = true; m.loaded.viewer.renderer.forceContextLoss(); m.loaded.viewer.dispose(); m.host.remove();
  } catch { /* 불러오지 못한 것 */ }
}

async function paintInto(canvas: HTMLCanvasElement, snapshot: ProjectSnapshot, frame: number, assets: SceneAsset[], held: Map<string, Held>, o: { format?: TextFormatter; text: boolean; transition?: boolean }): Promise<void> {
  await withModels([...held.values()], () => paintStill(canvas, { snapshot, assets, fps: snapshot.fps, frames: 1, seconds: 0, still: frame, ...(o.format ? { format: o.format } : {}) }, frame, held, { text: o.text, ...(o.transition === false ? { transition: false } : {}) }));
}
async function paint(snapshot: ProjectSnapshot, frame: number, size: Size, assets: SceneAsset[], held: Map<string, Held>, o: { format?: TextFormatter; text: boolean; transition?: boolean }): Promise<Blob> {
  const canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
  try {
    await paintInto(canvas, snapshot, frame, assets, held, o);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, THUMB_CONFIG.type, THUMB_CONFIG.quality));
    if (!blob) throw new Error('Couldn’t make the preview picture.');
    return blob;
  } finally { canvas.width = canvas.height = 0; }
}

const stepsOf = (m: ModelInfo) => new Set(m.instances.map((i) => i.step).filter((x) => x != null)).size >= 2;

/** 템플릿 카드 그림의 입력. text = 글자도 그린다 (기본 끔 — 카드는 모델만, 구도는 제목 자리를 피한 그대로) */
export type TemplateThumbInput = {
  slug: MediaTemplateSlug; model: ThumbModel; aspect: MediaAspect; background?: MediaBackground | null; size?: Size; work?: ThumbWork; text?: boolean; format?: TextFormatter;
  /** 그릴 프레임의 위치 0..1. 없으면 제목 프레임 */
  at?: number;
};
/** 템플릿 그림의 키: 모델 버전 · 템플릿 · 비율 · 배경 · 크기 · 그림을 바꾸는 작품 글 · 연출 */
export function templateThumbKey(o: TemplateThumbInput): string {
  return [...builtKeyParts(o), ...(o.at === undefined ? [] : [`at${Math.round(o.at * 1000)}`])].join('|');
}
/** 프로젝트를 만드는 데 쓰이는 값들의 키 (프레임 위치만 뺀 것) */
function builtKeyParts(o: TemplateThumbInput): (string | number | boolean)[] {
  const s = o.size ?? thumbSize(o.aspect); const w = o.work ?? {};
  return ['tpl', o.model.revisionId, o.slug, o.aspect, o.background ?? '', `${s.width}x${s.height}`, o.text ? 'text' : '', w.title ?? '', w.creator ?? '', w.partCount ?? '', w.frontYawDeg ?? '', w.style ?? '', w.hasSteps ?? '', w.atmosphere ?? '', w.feel ?? '', w.variant ?? ''];
}

/** 같은 모델 · 템플릿 · 연출의 프로젝트는 한 번만 만든다 (정지 그림 · 반복 미리보기가 같은 프로젝트를 쓴다). releaseThumbModels가 비운다 */
const builtMemo = new Map<string, ProjectSnapshot>();
function builtOf(o: TemplateThumbInput, info: ModelInfo): ProjectSnapshot {
  const key = builtKeyParts(o).join('|');
  const hit = builtMemo.get(key); if (hit) return hit;
  const w = o.work ?? {};
  let s = buildProjectFromTemplate(o.slug, {
    aspect: o.aspect, hasModel: true, modelAssetId: 'model', model: info, title: w.title ?? null, creator: w.creator ?? null,
    partCount: w.partCount ?? info.instances.length, hasBuildSteps: w.hasSteps ?? stepsOf(info), frontYawDeg: w.frontYawDeg ?? null, style: w.style ?? null,
  }).snapshot;
  if (isStyleSlug(w.style)) { const r = applyStyle(s, w.style); if (r.ok) s = r.snapshot; }
  // Mood · Feel · Variant: 사람이 고른 것, 없으면 템플릿이 추천하는 것 (고르면 적용되는 모습 그대로 — 저장하지 않고 입히기만)
  const rec = findTemplate(o.slug)?.defaults;
  const mood = w.atmosphere ?? rec?.atmosphere ?? null; const feel = w.feel ?? rec?.feel ?? null; const variant = w.variant ?? rec?.variant ?? null;
  if (mood) { const r = applyAtmosphere(s, mood, { store: false }); if (r.ok) s = r.snapshot; }
  if (feel) { const r = applyFeel(s, feel, { store: false }); if (r.ok) s = r.snapshot; }
  if (variant) { const r = setVariant(s, variant); if (r.ok) s = r.snapshot; }
  if (o.background) { const r = setProjectBackground(s, o.background); if (r.ok) s = r.snapshot; }
  if (builtMemo.size >= 16) builtMemo.delete(builtMemo.keys().next().value!);
  builtMemo.set(key, s);
  return s;
}

/**
 * 템플릿 카드의 그림: 그 템플릿을 사람의 모델로 만든 프로젝트(buildProjectFromTemplate — 스타일 · 배경을 고르면 입힌다)의 제목 프레임.
 * 같은 키는 한 번만 그린다. 돌려주는 것 = blob URL (캐시가 버리면 무효 — 화면은 thumbState로 본다)
 */
export function renderTemplateThumb(o: TemplateThumbInput): Promise<string> {
  const size = o.size ?? thumbSize(o.aspect);
  return request(templateThumbKey(o), async (gen) => {
    const m = await modelOf(o.model.revisionId, gen);
    const s = builtOf(o, m.info);
    await new Promise((r) => setTimeout(r, 0)); // 프로젝트를 만든 뒤 화면에 차례를 준다 (큰 모델은 만들기 · 그리기가 각각 길다 — 한 덩어리로 붙이지 않는다)
    const assets: SceneAsset[] = [{ id: 'model', kind: 'model', url: null, revisionId: o.model.revisionId, credit: o.model.credit ?? null }];
    const frame = o.at === undefined ? titleFrameOf(s) : Math.max(0, Math.min(s.durationFrames - 1, Math.round(o.at * (s.durationFrames - 1))));
    return paint(s, frame, size, assets, new Map([['model', m]]), { format: o.format, text: !!o.text });
  });
}

/**
 * 템플릿의 반복 미리보기를 연다 (공개 템플릿 화면 · 편집기 카드): 같은 모델 · 같은 프로젝트 만들기(buildProjectFromTemplate) 위에서 프레임을 그때그때 그린다.
 * 돌려주는 것 = 프로젝트의 fps · 길이 · 장면 + paint(frame, canvas): 그 프레임을 캔버스에 그린다 (미리보기 · 내보내기와 같은 evaluate() → paintFrame, 글자는 그리지 않는다).
 * 모델 뷰어(WebGL)는 모델 버전마다 하나뿐이라 몇 장을 동시에 움직여도 컨텍스트는 늘지 않는다. 편집기를 떠나 뷰어를 닫았으면(releaseThumbModels) paint가 실패한다
 */
export type TemplateLoop = {
  fps: number; durationFrames: number; scenes: { kind: 'model' | 'media'; startFrame: number; durationFrames: number }[];
  paint(frame: number, canvas: HTMLCanvasElement): Promise<void>;
};
export async function openTemplateLoop(o: TemplateThumbInput): Promise<TemplateLoop> {
  const gen = generation;
  const m = await modelOf(o.model.revisionId, gen);
  const s = builtOf(o, m.info);
  const assets: SceneAsset[] = [{ id: 'model', kind: 'model', url: null, revisionId: o.model.revisionId, credit: o.model.credit ?? null }];
  const held = new Map([['model', m]]);
  return {
    fps: s.fps, durationFrames: s.durationFrames, scenes: sortedScenes(s.scenes).map((x) => ({ kind: x.kind, startFrame: x.startFrame, durationFrames: x.durationFrames })),
    paint: (frame, canvas) => { if (gen !== generation || m.closed) return Promise.reject(new Error(CLOSED)); return paintInto(canvas, s, Math.max(0, Math.min(s.durationFrames - 1, Math.round(frame))), assets, held, { format: o.format, text: !!o.text }); },
  };
}

/**
 * 장면 그림의 키: 그 장면 · 그 때 보이는 글자 · 비율 · 작품 글 · 글자의 언어(locale — 글자를 그릴 때)가 바뀌면 바뀐다 (짧은 해시).
 * 카메라 경로(Quick "Camera path")가 있는 장면은 경로를 쓸 수 있는지(steerTrack problem — 끝 디테일 칸이 꺼졌는지 · 없어졌는지)도 본다:
 * 그 칸을 끄거나 바꾸면 장면은 그대로인데 카메라가 Auto로 돈다. 이미지 보정(snapshot.retouch)도 본다. 경로 · 보정이 없는 장면의 키는 예전과 같다
 */
export function sceneThumbKey(snapshot: ProjectSnapshot, sceneId: string, size: Size, withText = false, locale = '', frame: number | null = null): string {
  const sc = snapshot.scenes.find((x) => x.id === sceneId);
  const end = sc ? sc.startFrame + sc.durationFrames : 0;
  const texts = sc ? snapshot.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.startFrame < end && c.startFrame + c.durationFrames > sc.startFrame) })) : [];
  const steer = sc?.cameraTrack.options.path ? [steerTrack(snapshot, sc).problem ?? 'ok'] : []; // 시점(D10)의 모델 안 · 화면 밖은 시점 값 자체가 키에 있어 따로 보지 않는다
  const retouch = snapshot.retouch ? [snapshot.retouch] : []; // 이미지 보정(Retouch)이 썸네일에도 보이게 — 없으면 키는 예전과 같다
  const edits = snapshot.photoEdits && sc?.assetRefs.some((id) => snapshot.photoEdits![id]) ? [sc.assetRefs.map((id) => snapshot.photoEdits![id] ?? null)] : []; // 사진 편집(자르기 · 밝기)도
  const text = JSON.stringify([sc, snapshot.aspect, snapshot.work, snapshot.direction?.frontYawDeg ?? null, texts, ...steer, ...retouch, ...edits]);
  let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ['scene', sceneId, `${size.width}x${size.height}`, withText ? `text${locale ? `:${locale}` : ''}` : '', (h >>> 0).toString(36), text.length, ...(frame === null ? [] : [`f${frame}`])].join('|');
}

/**
 * 장면 띠의 그림: 프로젝트 스냅샷 그대로, 그 장면 가운데 프레임 (글자는 text일 때만). assets = 미리보기 · 내보내기에 넘기는 그 자산 목록 (모델은 revisionId로 불러온다).
 * frame = 그 장면 안의 다른 프레임 (전역 — Quick "Camera"의 시작 · 끝 시점 그림). 장면 밖이면 장면 끝으로 붙잡는다
 */
export function renderSceneThumb(snapshot: ProjectSnapshot, sceneId: string, size: Size = thumbSize(snapshot.aspect, THUMB_CONFIG.sceneShort), o: { assets: SceneAsset[]; format?: TextFormatter; text?: boolean; locale?: string; frame?: number }): Promise<string> {
  const at = snapshot.scenes.find((x) => x.id === sceneId);
  const pinned = o.frame === undefined || !at ? null : Math.max(at.startFrame, Math.min(at.startFrame + at.durationFrames - 1, Math.round(o.frame)));
  return request(sceneThumbKey(snapshot, sceneId, size, !!o.text, o.locale, pinned), async (gen) => {
    const frame = pinned ?? sceneThumbFrame(snapshot, sceneId);
    if (frame === null) throw new Error('This scene is gone.');
    const sc = sortedScenes(snapshot.scenes).find((x) => x.id === sceneId)!;
    // 이 장면에 나오는 파일만 불러온다 (장면의 사진 · 영상 · 모델, 그 때 얹은 그림)
    const end = sc.startFrame + sc.durationFrames;
    const used = new Set([...sc.assetRefs, ...(sc.environment.backgroundImage ? [sc.environment.backgroundImage.assetId] : []), ...snapshot.tracks.flatMap((t) => (t.hidden ? [] : t.clips.filter((c) => c.assetId && c.startFrame < end && c.startFrame + c.durationFrames > sc.startFrame).map((c) => c.assetId!)))]);
    const assets = o.assets.filter((a) => used.has(a.id) && a.kind !== 'audio');
    const held = new Map<string, Held>();
    for (const id of sc.kind === 'model' ? sc.assetRefs : []) {
      const a = assets.find((x) => x.id === id && x.kind === 'model');
      if (a?.revisionId) held.set(id, await modelOf(a.revisionId, gen));
    }
    // 시점 그림(frame을 준 것)은 들어오는 전환을 빼고 그 장면만 — 시작 시점은 전환 0% 자리다
    return paint(snapshot, frame, size, assets, held, { format: o.format, text: !!o.text, ...(pinned !== null ? { transition: false } : {}) });
  });
}
