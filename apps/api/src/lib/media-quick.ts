// Media Lab v2 · Quick Create (D4 MLQ01 · MLQ02 · MLM02): 짧은 편집 목록이 스냅샷에 하는 일. 순수 — 웹이 그대로 쓴다 (서버 전용 import 금지).
// ops.ts처럼 새 스냅샷을 돌려주고, 규칙을 어기면 바꾸지 않고 이유를 돌려준다. 사용자의 글자 · 음원은 끄기 전에는 지우지 않는다
import { MEDIA_CONFIG } from './media-config';
import {
  addClip, addTrack, applyTemplate, createClip, layoutScenes, mergeConflict, markSaved, minSceneFrames, maxTotalFrames, removeClip, resetHistory, safeZoneRect, sameContent, secondsToFrames, setSceneDuration, sortedScenes, uniqueId,
  type Box, type History, type MediaAspect, type MediaBackground, type MediaTemplateSlug, type OpResult, type ProjectSnapshot, type TemplatePart, type TextBinding, type WorkInfo,
} from './media-scene';

/** Quick Create에서 고르는 배경 (MLQ01 네 칸) */
export const QUICK_BACKGROUNDS: MediaBackground[] = ['studio_dark', 'studio_light', 'warm_paper', 'brick_red'];
/** 길이 (초). TBD — 새 프로젝트 마법사와 같은 값 */
export const QUICK_LENGTHS = [10, 20, 30] as const;
/** "Show in the video" 스위치 (MLQ01) */
export const QUICK_BINDINGS = ['title', 'creator', 'part-count', 'dimensions'] as const;
export type QuickBinding = (typeof QUICK_BINDINGS)[number];
/** 자동 저장을 기다리는 시간 (ms) */
export const AUTOSAVE_DELAY_MS = 800;

const DARK: MediaBackground[] = ['studio_dark', 'brick_red'];
const TEXT_ON = { dark: '#ffffff', light: '#161616' } as const;
const ok = (snapshot: ProjectSnapshot): OpResult => ({ ok: true, snapshot });

/** 작품 이름 · 창작자 이름 (글자는 이 값에 묶여 있어 모든 장면이 같이 바뀐다) */
export function setWork(s: ProjectSnapshot, patch: Partial<Pick<WorkInfo, 'title' | 'creator'>>): OpResult {
  const clean = (v: string | null | undefined) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trimStart().slice(0, 120) || null : null);
  const work = { ...s.work };
  if ('title' in patch) work.title = clean(patch.title);
  if ('creator' in patch) work.creator = clean(patch.creator);
  return ok({ ...s, work });
}

/** 모든 장면의 배경. 템플릿이 정한 글자색(흰색 · 검정)은 배경에 맞춰 같이 바꾼다 — 사용자가 고른 다른 색은 그대로 */
export function setBackground(s: ProjectSnapshot, bg: MediaBackground): OpResult {
  const color = DARK.includes(bg) ? TEXT_ON.dark : TEXT_ON.light;
  const tracks = s.tracks.map((t) => (t.type !== 'text' ? t : {
    ...t, clips: t.clips.map((c) => (c.textStyle && (c.textStyle.color === TEXT_ON.dark || c.textStyle.color === TEXT_ON.light) ? { ...c, textStyle: { ...c.textStyle, color } } : c)),
  }));
  return ok({ ...s, scenes: s.scenes.map((sc) => ({ ...sc, environment: { ...sc.environment, background: bg } })), tracks });
}
export const backgroundOf = (s: ProjectSnapshot): MediaBackground => sortedScenes(s.scenes)[0]?.environment.background ?? 'studio_dark';

/** 비율 바꾸기: 글자 · 그림 상자를 옛 안전영역 안의 같은 자리로 옮긴다 (SNS가 가리는 자리를 피한 채로) */
export function setAspect(s: ProjectSnapshot, aspect: MediaAspect): OpResult {
  if (aspect === s.aspect) return ok(s);
  const a = safeZoneRect(s.aspect), b = safeZoneRect(aspect);
  const move = (x: Box): Box => ({ x: b.x + ((x.x - a.x) / a.w) * b.w, y: b.y + ((x.y - a.y) / a.h) * b.h, w: (x.w / a.w) * b.w, h: (x.h / a.h) * b.h });
  const tracks = s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.box ? { ...c, box: move(c.box) } : c)) }));
  return ok({ ...s, aspect, tracks });
}

/** 전체 길이: 장면 · 글자 · 음원을 같은 비율로 늘이고 줄인다 (장면 최소 길이 · 전체 한도를 지킨다) */
export function setLength(s: ProjectSnapshot, seconds: number): OpResult {
  const total = secondsToFrames(seconds, s.fps);
  if (total === s.durationFrames) return ok(s);
  const scenes = sortedScenes(s.scenes); const min = minSceneFrames(s.fps);
  if (total > maxTotalFrames(s.fps)) return { ok: false, reason: 'too-long' };
  if (total < min * scenes.length) return { ok: false, reason: 'too-short' };
  const k = total / s.durationFrames;
  // 끝점을 반올림해 합이 정확히 total. 최소보다 짧으면 가장 긴 장면에서 빌린다
  const ends = scenes.map((sc) => Math.round((sc.startFrame + sc.durationFrames) * k)); ends[ends.length - 1] = total;
  const durs = ends.map((e, i) => e - (i ? ends[i - 1]! : 0));
  for (let i = 0; i < durs.length; i++) while (durs[i]! < min) { const j = durs.indexOf(Math.max(...durs)); durs[j]!--; durs[i]!++; }
  // 장면부터 (클립 없이 — 중간 길이에서 클립이 잘리지 않게), 그다음 클립을 같은 비율로 옮긴다
  let base: ProjectSnapshot = { ...s, tracks: [] };
  for (let i = 0; i < scenes.length; i++) {
    const r = setSceneDuration(base, scenes[i]!.id, durs[i]!);
    if (!r.ok) return r;
    base = r.snapshot;
  }
  const span = (start: number, dur: number) => { const a = Math.min(total - 1, Math.round(start * k)); return { start: a, dur: Math.max(1, Math.min(total, Math.round((start + dur) * k)) - a) }; };
  const tracks = s.tracks.map((t) => ({
    ...t,
    clips: t.clips.map((c) => {
      const x = span(c.startFrame, c.durationFrames);
      return { ...c, startFrame: x.start, durationFrames: x.dur, outFrame: c.inFrame + x.dur, fadeInFrames: Math.min(c.fadeInFrames, x.dur), fadeOutFrames: Math.min(c.fadeOutFrames, x.dur) };
    }),
  }));
  return ok(layoutScenes({ ...base, tracks }));
}
export const lengthSeconds = (s: ProjectSnapshot) => Math.round(s.durationFrames / s.fps);

/** 지금 영상에 나오는 작품 정보 글자 */
export function shownBindings(s: ProjectSnapshot): Record<QuickBinding, boolean> {
  const has = (b: TextBinding) => s.tracks.some((t) => t.type === 'text' && t.clips.some((c) => c.text?.binding === b));
  return { title: has('title'), creator: has('creator'), 'part-count': has('part-count'), dimensions: has('dimensions') };
}

// 새로 켠 글자의 자리 (템플릿과 같은 규칙: 제목 · 둘째 줄은 안전영역 아래, 세부는 위)
type Slot = 'title' | 'sub' | 'detail';
const SLOT_OF: Record<QuickBinding, Slot> = { title: 'title', creator: 'sub', 'part-count': 'detail', dimensions: 'detail' };
const SLOT_STYLE: Record<Slot, { size: number; weight: 400 | 500 | 700 }> = { title: { size: 72, weight: 700 }, sub: { size: 36, weight: 500 }, detail: { size: 40, weight: 500 } };
function slotBox(aspect: MediaAspect, slot: Slot): Box {
  const z = safeZoneRect(aspect); const [w, h] = MEDIA_CONFIG.image.size[aspect];
  const lh = (px: number) => (px * 1.3 * (Math.min(w, h) / 1080)) / h;
  const sub = lh(SLOT_STYLE.sub.size), title = lh(SLOT_STYLE.title.size), detail = lh(SLOT_STYLE.detail.size);
  if (slot === 'detail') return { x: z.x, y: z.y, w: z.w, h: detail };
  if (slot === 'sub') return { x: z.x, y: z.y + z.h - sub, w: z.w, h: sub };
  return { x: z.x, y: z.y + z.h - sub - title, w: z.w, h: title };
}

/**
 * 작품 정보 글자 켜기 · 끄기. 끄면 그 글자를 모두 뺀다. 켜면 마지막 장면에 하나 — 같은 자리 트랙이 비어 있으면 거기, 아니면 새 트랙.
 * 값이 없는 정보(크기 등)도 켤 수 있지만 값이 생길 때까지 화면에 나오지 않는다 (지어내지 않는다)
 */
export function setShown(s: ProjectSnapshot, binding: QuickBinding, on: boolean): OpResult {
  if (shownBindings(s)[binding] === on) return ok(s);
  if (!on) {
    let cur = s;
    for (const t of s.tracks) for (const c of t.clips) if (t.type === 'text' && c.text?.binding === binding) {
      const r = removeClip(cur, c.id); if (!r.ok) return r; cur = r.snapshot;
    }
    return ok(cur);
  }
  const last = sortedScenes(s.scenes).at(-1)!;
  const slot = SLOT_OF[binding]; const st = SLOT_STYLE[slot];
  const start = last.startFrame + Math.round(last.durationFrames * 0.15); const end = last.startFrame + last.durationFrames;
  const clip = createClip({
    id: uniqueId(s, `text-${binding}`), type: 'text', startFrame: start, durationFrames: end - start,
    fadeInFrames: Math.min(secondsToFrames(0.3, s.fps), Math.floor((end - start) / 3)),
    box: slotBox(s.aspect, slot), text: { binding, content: '' },
    textStyle: { size: st.size, weight: st.weight, color: DARK.includes(backgroundOf(s)) ? TEXT_ON.dark : TEXT_ON.light, align: 'left' },
  });
  const slotTrack = s.tracks.find((t) => t.id === `track-text-${slot}`);
  if (slotTrack) { const r = addClip(s, slotTrack.id, clip); if (r.ok) return r; }
  const names: Record<Slot, string> = { title: 'Title', sub: 'Second line', detail: 'Details' };
  const t = addTrack(s, 'text', names[slot]);
  if (!t.ok) return t;
  return addClip(t.snapshot, t.trackId!, { ...clip, id: uniqueId(t.snapshot, `text-${binding}`) });
}

/** 음원: 고른 음원을 처음부터 끝까지 한 줄 (끝에서 1초 동안 줄어든다). null이면 음원 클립을 모두 뺀다 */
export function setMusic(s: ProjectSnapshot, assetId: string | null): OpResult {
  let cur: ProjectSnapshot = { ...s, tracks: s.tracks.filter((t) => t.type !== 'audio') };
  if (!assetId) return ok(cur);
  if (!cur.assets.some((a) => a.id === assetId)) cur = { ...cur, assets: [...cur.assets, { id: assetId, kind: 'audio' }] };
  else if (cur.assets.find((a) => a.id === assetId)!.kind !== 'audio') return { ok: false, reason: 'out-of-range' };
  const t = addTrack(cur, 'audio', 'Music');
  if (!t.ok) return t;
  return addClip(t.snapshot, t.trackId!, createClip({ id: uniqueId(t.snapshot, 'music'), type: 'audio', startFrame: 0, durationFrames: cur.durationFrames, assetId, audioGain: 0.8, fadeOutFrames: Math.min(secondsToFrames(1, s.fps), cur.durationFrames) }));
}
export const musicOf = (s: ProjectSnapshot): string | null => s.tracks.find((t) => t.type === 'audio')?.clips[0]?.assetId ?? null;

/** 템플릿 바꾸기 미리 보기 (MLQ02): 새 스냅샷과 남는 것 · 템플릿 것으로 돌아가는 것 */
export function previewTemplateSwitch(s: ProjectSnapshot, slug: MediaTemplateSlug, o: { hasBuildSteps?: boolean } = {}): { snapshot: ProjectSnapshot; kept: TemplatePart[]; reset: TemplatePart[] } {
  const r = applyTemplate(s, slug, 'keep-content', o);
  return { snapshot: r.snapshot, kept: r.kept, reset: r.reset };
}

/**
 * 미리보기에서 조립을 보이는 법: 뷰어는 "n단계까지" 만 그릴 수 있다 — 지금 놓인 부품 수만큼 단계 순서로 센 단계를 돌려준다.
 * 단계 정보가 없거나 조립 중이 아니면 null (완성 모습)
 */
export function assemblyStep(steps: (number | null | undefined)[], model: { assembled: number | null; instances: Record<string, { visible: boolean }> } | null): number | null {
  if (!model || model.assembled === null || model.assembled >= 1) return null;
  const known = steps.filter((x): x is number => typeof x === 'number').sort((a, b) => a - b);
  if (!known.length) return null;
  const hidden = Object.values(model.instances).filter((i) => !i.visible).length;
  const placed = Math.max(0, steps.length - hidden);
  return placed === 0 ? known[0]! - 1 : known[Math.min(placed, known.length) - 1]!;
}

// ── 자동 저장
export type SaveState = 'saved' | 'saving' | 'conflict' | 'error';
export type SaveResult = { ok: true; revision: number } | { ok: false; code: 'not_found' | 'invalid' | 'conflict' | 'rate_limited'; current?: { revision: number; snapshot: ProjectSnapshot } };
/** 저장이 너무 잦다고(rate_limited) 하면 이만큼 기다렸다가 다시 보낸다 — 그동안 "Saving…", 편집은 그대로 남는다 */
export const SAVE_RETRY_MS = 5_000;

/**
 * 저장 응답을 받은 뒤: 받아들여졌으면 보낸 상태를 저장된 것으로 (그 사이 고친 것은 dirty로 남아 다시 저장된다).
 * 충돌이면 mergeConflict로 — 내용이 같으면 서버 revision만 받고, 다르면 conflict (덮어쓰지 않는다). 너무 잦으면(rate_limited) 그대로 두고 다시 저장
 */
export function afterSave(h: History<ProjectSnapshot>, sent: ProjectSnapshot, r: SaveResult): { history: History<ProjectSnapshot>; state: SaveState; latest: { revision: number; snapshot: ProjectSnapshot } | null } {
  if (r.ok) return { history: markSaved(h, sent, r.revision), state: 'saved', latest: null };
  if (r.code === 'rate_limited') return { history: h, state: 'saving', latest: null }; // 고친 것은 그대로 (dirty) — 조금 뒤 다시 저장
  if (r.code !== 'conflict' || !r.current) return { history: h, state: 'error', latest: null };
  const m = mergeConflict({ baseRevision: h.baseRevision, snapshot: h.present, dirty: h.present !== h.saved }, r.current);
  if (m.kind === 'clean' && m.action === 'take-remote') {
    const same = sameContent(h.present, r.current.snapshot);
    return { history: same ? markSaved(h, h.present, r.current.revision) : takeLatest(h, r.current), state: 'saved', latest: null };
  }
  return { history: h, state: 'conflict', latest: r.current };
}
/** 충돌에서 "최신 불러오기": 서버 것으로 바꾸고 이력을 비운다 */
export const takeLatest = (h: History<ProjectSnapshot>, latest: { revision: number; snapshot: ProjectSnapshot }) => resetHistory(h, latest.snapshot, latest.revision);
