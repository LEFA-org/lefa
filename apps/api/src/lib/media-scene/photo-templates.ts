// 사진 템플릿 (실물 창작자 P1 · D16): Build Timelapse · Before & After — 3D 모델 없이 사진만으로 만든다 (photoFirst).
// 장면 = Build Timelapse: Open(첫 사진) · Timelapse(사진 전부를 mediaSequence로 차례로) · Final(마지막 사진 + 작품 이름) / Before & After: Before · After(디졸브) · Title.
// 영상 길이 = 사진 수 × Speed (템플릿이 길이를 고정하지 않는다 — 사진을 되풀이하지 않는다). 숫자는 모두 media-physical-p1-config의 TBD.
// 순수 — 템플릿 만들기(templates.ts buildProjectFromTemplate) · Quick의 편집(아래 ops) · 테스트가 같이 쓴다
import { PHYSICAL_CONFIG, type PhysicalSpeed } from '../media-physical-p1-config';
import { createClip, createScene, createTrack, EMPTY_WORK, type OpResult } from './ops';
import { backgroundImageIds, backgroundImageOf } from './background-image';
import { dayLabelState, isDateOrdered, moveItem, SEQUENCE_MAX } from './photo-sequence';
import {
  DEFAULT_FPS, SCENE_LIMITS, SCENE_SCHEMA_VERSION, maxTotalFrames, minSceneFrames, overlappingClips, secondsToFrames, sortedScenes,
  type AssetRef, type Clip, type MediaAspect, type MediaBackground, type ProjectSnapshot, type Scene, type Track,
} from './schema';
import { elementBox } from './media-clip';
import { withResizedKeys } from './gain-keys';
import { SLOT_STYLE } from './title-slot';
import { lineHeightFrac } from './text-edit';
import { safeZoneRect } from './text';

export const PHOTO_TEMPLATE_SLUGS = ['build-timelapse', 'before-after', 'detail-reveal', 'final-brick', 'technique-tutorial', 'photo-carousel'] as const;
export type PhotoTemplateSlug = (typeof PHOTO_TEMPLATE_SLUGS)[number];
/** P1 템플릿 (이 파일이 만든다) · P2 템플릿 (Detail Reveal · Final Brick — ./photo-p2가 만든다) */
export type PhotoP1Slug = 'build-timelapse' | 'before-after';
export const isPhotoP2Template = (slug: unknown): slug is 'detail-reveal' | 'final-brick' => slug === 'detail-reveal' || slug === 'final-brick';
export const isPhotoTemplate = (slug: unknown): slug is PhotoTemplateSlug => (PHOTO_TEMPLATE_SLUGS as readonly unknown[]).includes(slug);

/** 템플릿 카드의 한 줄 · 필요한 사진 수 (갤러리 잠금) */
export const photoTemplateMin = (slug: PhotoTemplateSlug): number => (slug === 'build-timelapse' ? PHYSICAL_CONFIG.minPhotos.timelapse : slug === 'before-after' ? PHYSICAL_CONFIG.minPhotos.beforeAfter : 1);

/** Build Log로 시작할 때 미리 고르는 템플릿: 3장 이상 → Build Timelapse, 딱 2장 → Before & After, 그 밖에는 고르지 않는다 (기본값 · D16 §2-1) */
export function startTemplateFor(photos: number): PhotoTemplateSlug | null {
  if (photos >= PHYSICAL_CONFIG.minPhotos.timelapse) return 'build-timelapse';
  return photos >= PHYSICAL_CONFIG.minPhotos.beforeAfter ? 'before-after' : null;
}

export type PhotoBuild = {
  aspect: MediaAspect; fps?: number;
  /** 사진 자산 id (순서대로 — Build Log면 날짜순). 한도(maxPhotos)를 넘는 것은 잘라 낸다 */
  photos: string[];
  /** 자산 id → 글 날짜 (YYYY-MM-DD). 없는 사진이 하나라도 있으면 Day 글자는 쓰지 않는다 */
  dates?: Record<string, string | undefined>;
  title?: string | null; creator?: string | null;
  background: MediaBackground;
  speed?: PhysicalSpeed; hold?: boolean; labels?: boolean;
  musicAssetId?: string | null; logoAssetId?: string | null;
  /** 위 말고 스냅샷에 그대로 둘 자산 (모델 · 다른 사진 · 영상) */
  extraAssets?: AssetRef[];
  /** Before & After: 사람이 고른 Before · After 사진 (없으면 첫 사진 · 마지막 사진) */
  before?: string | null; after?: string | null;
  /** 끝 화면의 크레딧 줄 (P2 — 모든 사진 템플릿). 비면 없다 */
  credit?: string | null;
  /** Detail Reveal (P2): 가까이 볼 점 (없으면 가운데 하나) · 점마다 머무는 시간(초) · 전체 장면에 쓸 사진 (없으면 마지막 사진) */
  focus?: { x: number; y: number; level: 'close' | 'closer' }[]; holdS?: number; photo?: string | null;
  /** Final Brick (P2): 영상 클립(선택) · 그 원본 길이(초) · 배속 · 마지막 벽돌 느리게 */
  clip?: string | null; clipSeconds?: number | null; rate?: number; ramp?: boolean;
  /** Technique Tutorial · Photo carousel (P3): 단계(없으면 사진 순서대로) · 번호 모양 · 단계 시간(초) · Ending */
  steps?: { photo?: string | null; caption?: string; parts?: string }[]; numberStyle?: 'step' | 'plain' | 'of'; timeS?: number; ending?: 'free' | 'instructions';
};

export const ENV = (background: MediaBackground): Scene['environment'] => ({ background, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } });
export const photoScene = (o: Partial<Scene> & Pick<Scene, 'id' | 'durationFrames'>, background: MediaBackground): Scene =>
  createScene({ kind: 'media', environment: ENV(background), cameraTrack: { preset: null, options: createScene({ id: 'x', durationFrames: 1 }).cameraTrack.options, keyframes: [] }, mediaMotion: null, ...o });

/** 크레딧 줄의 글자 크기 (짧은 변 1080 기준 px) — 둘째 줄보다 작게. TBD */
export const CREDIT_SIZE = 28;
export const CREDIT_TRACK = 'track-text-credit';
/**
 * 제목 · 둘째 줄 · 크레딧 줄 글자의 자리 (안전영역 아래부터 위로: 크레딧 → 둘째 줄 → 제목). 템플릿 엔딩 카드와 같은 자리.
 * 크레딧 줄이 없으면 둘째 줄이 맨 아래 (예전 모양 그대로)
 */
export function titleBox(aspect: MediaAspect, credit = false): { title: Clip['box']; sub: Clip['box']; credit: Clip['box'] } {
  const z = safeZoneRect(aspect); const cr = lineHeightFrac(aspect, CREDIT_SIZE), sub = lineHeightFrac(aspect, SLOT_STYLE.sub.size), title = lineHeightFrac(aspect, SLOT_STYLE.title.size);
  const bottom = z.y + z.h - (credit ? cr : 0);
  return { credit: { x: z.x, y: z.y + z.h - cr, w: z.w, h: cr }, sub: { x: z.x, y: bottom - sub, w: z.w, h: sub }, title: { x: z.x, y: bottom - sub - title, w: z.w, h: title } };
}
export const ink = (bg: MediaBackground) => (bg === 'studio_dark' || bg === 'brick_red' ? '#ffffff' : '#161616');

/** 마지막 장면(Final · Title) 위의 작품 이름 · 만든 이 · 크레딧 글자 */
export function endingTracks(o: Pick<PhotoBuild, 'aspect' | 'title' | 'creator' | 'credit' | 'background'>, fps: number, start: number, dur: number): Track[] {
  const credit = !!o.credit?.trim(); const box = titleBox(o.aspect, credit); const fade = Math.min(secondsToFrames(0.3, fps), Math.floor(dur / 3)); const out: Track[] = [];
  const clip = (slot: 'title' | 'sub', binding: 'title' | 'creator') => createClip({
    id: `text-${slot}-1`, type: 'text', startFrame: start, durationFrames: dur, fadeInFrames: fade, box: box[slot], text: { binding, content: '' },
    textStyle: { size: SLOT_STYLE[slot].size, weight: SLOT_STYLE[slot].weight, color: ink(o.background), align: 'left' },
  });
  if (o.title?.trim()) out.push(createTrack({ id: 'track-text-title', type: 'text', name: 'Title', zIndex: 10, clips: [clip('title', 'title')] }));
  if (o.creator?.trim()) out.push(createTrack({ id: 'track-text-sub', type: 'text', name: 'Second line', zIndex: 11, clips: [clip('sub', 'creator')] }));
  if (credit) out.push(creditTrack(o.aspect, o.credit!.trim(), o.background, start, dur, fade));
  return out;
}
export function creditTrack(aspect: MediaAspect, text: string, background: MediaBackground, start: number, dur: number, fadeInFrames: number): Track {
  return createTrack({ id: CREDIT_TRACK, type: 'text', name: 'Credit line', zIndex: 12, clips: [createClip({
    id: 'text-credit-1', type: 'text', startFrame: start, durationFrames: dur, fadeInFrames, box: titleBox(aspect, true).credit, text: { binding: 'custom', content: text },
    textStyle: { size: CREDIT_SIZE, weight: 500, color: ink(background), align: 'left' },
  })] });
}

/** 음악(전체 길이) · 로고(마지막 장면) — 템플릿 공통 */
export function extraTracks(o: PhotoBuild, fps: number, total: number, last: Scene): Track[] {
  const out: Track[] = [];
  if (o.musicAssetId) out.push(createTrack({ id: 'track-audio-music', type: 'audio', name: 'Music', zIndex: 0, clips: [createClip({ id: 'music-1', type: 'audio', startFrame: 0, durationFrames: total, assetId: o.musicAssetId, audioGain: 0.8, fadeOutFrames: secondsToFrames(1, fps) })] }));
  if (o.logoAssetId) out.push(createTrack({ id: 'track-overlay-logo', type: 'overlay', name: 'Logo', zIndex: 30, clips: [createClip({
    id: 'logo-1', type: 'overlay', startFrame: last.startFrame, durationFrames: last.durationFrames, box: elementBox(o.aspect, 'top-right'), assetId: o.logoAssetId, fadeInFrames: Math.min(secondsToFrames(0.3, fps), Math.floor(last.durationFrames / 3)),
  })] }));
  return out;
}

export const assetList = (o: PhotoBuild, photos: string[]): AssetRef[] => {
  const seen = new Set<string>(); const out: AssetRef[] = [];
  const add = (a: AssetRef) => { if (!seen.has(a.id)) { seen.add(a.id); out.push(a); } };
  (o.extraAssets ?? []).forEach(add);
  photos.forEach((id) => add({ id, kind: 'image', ...(o.dates?.[id] ? { date: o.dates[id]! } : {}) }));
  for (const id of [o.before, o.after]) if (id && !seen.has(id)) add({ id, kind: 'image', ...(o.dates?.[id] ? { date: o.dates[id]! } : {}) });
  if (o.musicAssetId) add({ id: o.musicAssetId, kind: 'audio' });
  if (o.logoAssetId) add({ id: o.logoAssetId, kind: 'image' });
  return out;
};

/** 사진 한 장의 시간(초) → 초당 장수 */
export const speedHz = (speed: PhysicalSpeed): number => 1 / PHYSICAL_CONFIG.speeds[speed];
/** 지금 hz가 어느 Speed인가 (Speed 칩의 선택 표시). 어느 것도 아니면 null */
export const speedOf = (hz: number): PhysicalSpeed | null => (Object.keys(PHYSICAL_CONFIG.speeds) as PhysicalSpeed[]).find((k) => Math.abs(speedHz(k) - hz) < 1e-6) ?? null;
/** 사진 n장을 hz로 넘기는 장면의 길이 (프레임): 사진 수 × 장당 시간, 장면 최소 길이보다 짧으면 최소로 */
export const sequenceFrames = (n: number, hz: number, fps: number): number => Math.max(minSceneFrames(fps), Math.round((Math.max(1, n) / hz) * fps));
export const finalFrames = (hold: boolean, fps: number): number => secondsToFrames(hold ? PHYSICAL_CONFIG.holdLastS : PHYSICAL_CONFIG.finalS, fps);

/** Build Timelapse */
function buildTimelapse(o: PhotoBuild): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS; const C = PHYSICAL_CONFIG;
  const photos = o.photos.slice(0, SEQUENCE_MAX); const first = photos[0] ?? null; const last = photos[photos.length - 1] ?? null;
  const hz = speedHz(o.speed ?? C.defaultSpeed); const hold = o.hold ?? true;
  const assets = assetList(o, photos);
  const day = dayLabelState({ assets, scenes: [] }, photos).ok && o.labels !== false;
  const label = day ? ({ label: 'day' as const }) : {};
  const seq = { hz, blend: true, ...label };
  const dur = { open: Math.max(minSceneFrames(fps), secondsToFrames(C.openS, fps)), seq: sequenceFrames(photos.length, hz, fps), final: Math.max(minSceneFrames(fps), finalFrames(hold, fps)) };
  const scenes: Scene[] = [
    photoScene({ id: 'scene-1', name: 'Open', order: 0, startFrame: 0, durationFrames: dur.open, assetRefs: first ? [first] : [], ...(day ? { mediaSequence: { hz: 1, blend: false, label: 'day' as const } } : {}) }, o.background),
    photoScene({ id: 'scene-2', name: 'Timelapse', order: 1, startFrame: dur.open, durationFrames: dur.seq, assetRefs: photos, mediaSequence: seq }, o.background),
    photoScene({ id: 'scene-3', name: 'Final', order: 2, startFrame: dur.open + dur.seq, durationFrames: dur.final, assetRefs: last ? [last] : [], ...(day ? { mediaSequence: { hz: 1, blend: false, label: 'day' as const } } : {}) }, o.background),
  ];
  const total = dur.open + dur.seq + dur.final;
  const tracks = [...endingTracks(o, fps, scenes[2]!.startFrame, dur.final), ...extraTracks(o, fps, total, scenes[2]!)];
  return { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: total, work: { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null }, assets, scenes, tracks, templateSlug: 'build-timelapse' };
}

/** Before & After */
function buildBeforeAfter(o: PhotoBuild): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS; const B = PHYSICAL_CONFIG.beforeAfter;
  const photos = o.photos.slice(0, SEQUENCE_MAX);
  const before = o.before ?? photos[0] ?? null; const after = o.after ?? (photos.length > 1 ? photos[photos.length - 1]! : null);
  const labels = o.labels !== false;
  const assets = assetList({ ...o, before, after }, photos);
  const lab = (l: 'before' | 'after') => (labels ? { mediaSequence: { hz: 1, blend: false, label: l } } : {});
  const d = { before: Math.max(minSceneFrames(fps), secondsToFrames(B.beforeS, fps)), after: Math.max(minSceneFrames(fps), secondsToFrames(B.afterS, fps)), title: Math.max(minSceneFrames(fps), secondsToFrames(B.titleS, fps)) };
  const cross = Math.min(secondsToFrames(B.dissolveS, fps), Math.floor(d.after / 2), d.before);
  const scenes: Scene[] = [
    photoScene({ id: 'scene-1', name: 'Before', order: 0, startFrame: 0, durationFrames: d.before, assetRefs: before ? [before] : [], ...lab('before') }, o.background),
    photoScene({ id: 'scene-2', name: 'After', order: 1, startFrame: d.before, durationFrames: d.after, assetRefs: after ? [after] : [], ...lab('after'),
      transition: cross > 0 ? { type: 'cross-dissolve', durationFrames: cross } : { type: 'cut', durationFrames: 0 } }, o.background),
    photoScene({ id: 'scene-3', name: 'Title', order: 2, startFrame: d.before + d.after, durationFrames: d.title, assetRefs: after ? [after] : [] }, o.background),
  ];
  const total = d.before + d.after + d.title;
  const tracks = [...endingTracks(o, fps, scenes[2]!.startFrame, d.title), ...extraTracks(o, fps, total, scenes[2]!)];
  return { schemaVersion: SCENE_SCHEMA_VERSION, aspect: o.aspect, fps, durationFrames: total, work: { ...EMPTY_WORK, title: o.title?.trim() || null, creator: o.creator?.trim() || null }, assets, scenes, tracks, templateSlug: 'before-after' };
}

/** 사진 템플릿으로 프로젝트를 만든다 (buildProjectFromTemplate이 부른다). 사진이 모자라도 만든다 — 못 쓰는 것은 갤러리가 잠그고 편집기가 이유를 말한다 */
export function buildPhotoTemplate(slug: PhotoP1Slug, o: PhotoBuild): ProjectSnapshot {
  return slug === 'build-timelapse' ? buildTimelapse(o) : buildBeforeAfter(o);
}

// ── 편집 (Quick "Timelapse" · "Before & After" 묶음) ──
export type TimelapseParts = { open: Scene | null; seq: Scene; final: Scene | null; photos: string[]; speed: PhysicalSpeed | null; hz: number; hold: boolean; days: boolean };
/** Build Timelapse 스냅샷에서 장면 셋을 찾는다 (사람이 Fine-tune에서 장면을 더해도 첫 mediaSequence 장면을 기준으로). 아니면 null */
export function timelapseOf(s: ProjectSnapshot): TimelapseParts | null {
  const list = sortedScenes(s.scenes);
  // 사진을 넘기는 장면 = hz가 1이 아닌 mediaSequence (Open · Final의 글자 전용 mediaSequence는 hz 1 — Speed는 2 · 4 · 8.3장/초라 1이 아니다)
  const at = list.findIndex((x) => !!x.mediaSequence && x.mediaSequence.hz !== 1 && (x.mediaSequence.label === undefined || x.mediaSequence.label === 'day'));
  if (s.templateSlug !== 'build-timelapse' || at < 0) return null;
  const seq = list[at]!; const fps = s.fps;
  // Open · Final은 바로 이웃한 사진 장면만 (Fine-tune에서 3D 장면을 옆에 넣어도 거기에 사진 · mediaSequence를 쓰지 않는다)
  const isPhoto = (x: Scene | undefined): x is Scene => !!x && x.kind === 'media';
  const final = isPhoto(list[at + 1]) ? list[at + 1]! : null; const open = at > 0 && isPhoto(list[at - 1]) ? list[at - 1]! : null;
  const hold = final ? final.durationFrames > finalFrames(false, fps) : false;
  return { open, seq, final, photos: seq.assetRefs, speed: speedOf(seq.mediaSequence!.hz), hz: seq.mediaSequence!.hz, hold, days: seq.mediaSequence!.label === 'day' };
}

/** 장면 길이가 바뀐 뒤 글자 · 얹은 것 · 음악을 따라 옮긴다: 그 클립이 시작한 옛 장면이 움직인 만큼, 장면 끝에 닿아 있던 끝은 새 끝에 (음악은 전체 길이로) */
export function retimeContent(before: ProjectSnapshot, after: ProjectSnapshot): ProjectSnapshot {
  const old = new Map(before.scenes.map((x) => [x.id, x])); const cur = new Map(after.scenes.map((x) => [x.id, x]));
  const oldList = sortedScenes(before.scenes); const total = after.durationFrames;
  const tracks = after.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => {
    if (t.type === 'audio') {
      const whole = c.startFrame === 0 && c.startFrame + c.durationFrames === before.durationFrames;
      const d = whole ? total : Math.min(c.durationFrames, Math.max(1, total - c.startFrame));
      return d === c.durationFrames ? c : withResizedKeys(c, { ...c, durationFrames: d, outFrame: c.inFrame + d }); // 볼륨 점도 새 길이 안으로 (gain-key-range)
    }
    const owner = oldList.find((x) => c.startFrame >= x.startFrame && c.startFrame < x.startFrame + x.durationFrames) ?? oldList[oldList.length - 1];
    const now = owner ? cur.get(owner.id) : undefined; if (!owner || !now) return c;
    const delta = now.startFrame - old.get(owner.id)!.startFrame;
    const oldEnd = c.startFrame + c.durationFrames; const touchesEnd = oldEnd >= owner.startFrame + owner.durationFrames;
    const start = c.startFrame + delta; const end = touchesEnd ? now.startFrame + now.durationFrames : oldEnd + delta;
    const d = Math.max(1, Math.min(end, total) - start);
    return start === c.startFrame && d === c.durationFrames ? c : { ...c, startFrame: start, durationFrames: d, outFrame: c.inFrame + d, fadeInFrames: Math.min(c.fadeInFrames, Math.floor(d / 2)), fadeOutFrames: Math.min(c.fadeOutFrames, Math.floor(d / 2)) };
  }) }));
  return { ...after, tracks };
}

/** 클립을 start부터 d 프레임으로 (페이드 · 볼륨 점도 새 길이 안으로) */
const placeClip = (c: Clip, start: number, d: number): Clip => (start === c.startFrame && d === c.durationFrames ? c
  : withResizedKeys(c, { ...c, startFrame: start, durationFrames: d, outFrame: c.inFrame + d, fadeInFrames: Math.min(c.fadeInFrames, Math.floor(d / 2)), fadeOutFrames: Math.min(c.fadeOutFrames, Math.floor(d / 2)) }));
/** 끝(total)을 넘는 클립만 끝 안으로 당긴 모습 */
const pulledIn = (clips: Clip[], total: number): Clip[] => clips.map((c) => {
  if (c.startFrame + c.durationFrames <= total) return c;
  const d = Math.min(c.durationFrames, total);
  return placeClip(c, Math.max(0, Math.min(c.startFrame, total - d)), d);
});
/** 끝 안으로 당기기만 하면 같은 줄에서 겹치는가 (겹친 줄은 저장이 거절된다) */
export const stacksWhenPulled = (clips: Clip[], total: number): boolean => overlappingClips(pulledIn(clips, total)).length > 0;

/**
 * 전체 길이가 바뀐 뒤: 전체 길이였던 음악은 새 길이로, 끝을 넘는 글자 · 그림은 끝 안으로 당긴다 (템플릿 바꾸기).
 * 당기면 같은 줄의 앞 클립 위에 겹치는 줄은 그 줄의 시작 · 끝을 같은 비율로 줄인다 — 순서와 사이가 남고 겹치지 않는다
 */
export function fitClipsToTotal(s: ProjectSnapshot): ProjectSnapshot {
  const total = s.durationFrames;
  const tracks = s.tracks.map((t) => {
    if (!stacksWhenPulled(t.clips, total)) return { ...t, clips: pulledIn(t.clips, total) };
    const k = total / Math.max(...t.clips.map((c) => c.startFrame + c.durationFrames));
    return { ...t, clips: t.clips.map((c) => {
      const start = Math.round(c.startFrame * k);
      return placeClip(c, start, Math.max(1, Math.round((c.startFrame + c.durationFrames) * k) - start));
    }) };
  });
  return { ...s, tracks };
}

/** 장면 길이 · 사진 목록을 새로 맞춘다 (속도 · 멈춤 · 사진 선택이 같이 쓴다). 장면은 순서대로 이어 붙이고 글자는 따라 옮긴다 */
export function relayout(s: ProjectSnapshot, patch: Record<string, Partial<Scene>>): OpResult { return placeScenes(s, s.scenes.map((x) => (patch[x.id] ? { ...x, ...patch[x.id] } : x))); }
/** 장면 목록을 순서대로 이어 붙이고 (시작 프레임 · 전체 길이) 글자 · 얹은 것 · 음악이 따라 옮긴다. 전체 한도를 넘으면 거절 */
export function placeScenes(s: ProjectSnapshot, scenes: Scene[]): OpResult {
  // 배경 사진은 프로젝트에 하나 — 템플릿이 새로 만든 장면에도 같은 사진을 이어 준다
  const bgPhoto = backgroundImageOf(s);
  let at = 0; const laid = sortedScenes(scenes).map((x, i) => { const n = { ...x, ...(bgPhoto && !x.environment.backgroundImage ? { environment: { ...x.environment, backgroundImage: bgPhoto } } : {}), order: i, startFrame: at }; at += x.durationFrames; return n; });
  if (at > maxTotalFrames(s.fps)) return { ok: false, reason: 'too-long' };
  return { ok: true, snapshot: retimeContent(s, { ...s, scenes: laid, durationFrames: at }) };
}

/** Speed: 사진 한 장의 시간을 바꾼다 — 장면 길이도 따라 바뀐다 (사진 수 × 장당 시간) */
export function setTimelapseSpeed(s: ProjectSnapshot, speed: PhysicalSpeed): OpResult {
  const t = timelapseOf(s); if (!t) return { ok: false, reason: 'not-found' };
  const hz = speedHz(speed);
  return relayout(s, { [t.seq.id]: { mediaSequence: { ...t.seq.mediaSequence!, hz }, durationFrames: sequenceFrames(t.seq.assetRefs.length, hz, s.fps) } });
}

/** Hold the last photo: Final 장면을 길게(멈춤 켬) 또는 짧게 */
export function setTimelapseHold(s: ProjectSnapshot, hold: boolean): OpResult {
  const t = timelapseOf(s); if (!t?.final) return { ok: false, reason: 'not-found' };
  return relayout(s, { [t.final.id]: { durationFrames: Math.max(minSceneFrames(s.fps), finalFrames(hold, s.fps)) } });
}

/** Day 글자 켜고 끄기 (세 장면이 같이). 날짜가 없거나 순서가 날짜순이 아니면 켤 수 없다 */
export function setTimelapseDays(s: ProjectSnapshot, on: boolean): OpResult {
  const t = timelapseOf(s); if (!t) return { ok: false, reason: 'not-found' };
  if (on && !dayLabelState(s, t.photos).ok) return { ok: false, reason: 'out-of-range' };
  const { label: _l, ...rest } = t.seq.mediaSequence!; void _l;
  const patch: Record<string, Partial<Scene>> = { [t.seq.id]: { mediaSequence: on ? { ...rest, label: 'day' } : rest } };
  for (const sc of [t.open, t.final]) if (sc) patch[sc.id] = { mediaSequence: on ? { hz: 1, blend: false, label: 'day' } : undefined };
  return relayout(s, patch);
}

/**
 * 사진 선택 · 순서를 한 번에 정한다 (끌기 · Move earlier/later · Remove · Choose photos가 모두 이것): 앞 사진 → Open, 뒤 사진 → Final, 가운데 → Timelapse(장면 길이도 따라).
 * 한도(maxPhotos)를 넘으면 거절 · 프로젝트에 없는 사진은 거절. 순서가 날짜순이 아니게 되면 Day 글자는 저절로 꺼진다 (거꾸로 세는 영상을 막는다)
 */
export function setTimelapsePhotos(s: ProjectSnapshot, ids: string[]): OpResult {
  const t = timelapseOf(s); if (!t) return { ok: false, reason: 'not-found' };
  if (!ids.length || ids.length > SEQUENCE_MAX) return { ok: false, reason: 'out-of-range' };
  const known = new Set(s.assets.filter((a) => a.kind === 'image').map((a) => a.id));
  if (ids.some((id) => !known.has(id)) || new Set(ids).size !== ids.length) return { ok: false, reason: 'not-found' };
  const by = new Map(s.assets.map((a) => [a.id, a])); const ordered = isDateOrdered(ids.map((id) => by.get(id)?.date));
  const days = t.days && ordered; const { label: _l, ...rest } = t.seq.mediaSequence!; void _l;
  const patch: Record<string, Partial<Scene>> = { [t.seq.id]: { assetRefs: ids, mediaSequence: days ? { ...rest, label: 'day' } : rest, durationFrames: sequenceFrames(ids.length, t.hz, s.fps) } };
  const cap = days ? { hz: 1, blend: false, label: 'day' as const } : undefined;
  if (t.open) patch[t.open.id] = { assetRefs: [ids[0]!], mediaSequence: cap };
  if (t.final) patch[t.final.id] = { assetRefs: [ids[ids.length - 1]!], mediaSequence: cap };
  return relayout(s, patch);
}
export const moveTimelapsePhoto = (s: ProjectSnapshot, from: number, to: number): OpResult => {
  const t = timelapseOf(s); if (!t) return { ok: false, reason: 'not-found' };
  return setTimelapsePhotos(s, moveItem(t.photos, from, to));
};
export const removeTimelapsePhoto = (s: ProjectSnapshot, index: number): OpResult => {
  const t = timelapseOf(s); if (!t || t.photos.length <= 1) return { ok: false, reason: 'not-found' };
  return setTimelapsePhotos(s, t.photos.filter((_, i) => i !== index));
};

export type BeforeAfterParts = { before: Scene; after: Scene; title: Scene | null; beforeId: string | null; afterId: string | null; labels: boolean };
/** Before & After 스냅샷의 장면 셋 (Before · After · Title). 아니면 null */
export function beforeAfterOf(s: ProjectSnapshot): BeforeAfterParts | null {
  if (s.templateSlug !== 'before-after') return null;
  const list = sortedScenes(s.scenes); const before = list[0], after = list[1]; if (!before || !after) return null;
  return { before, after, title: list[2] ?? null, beforeId: before.assetRefs[0] ?? null, afterId: after.assetRefs[0] ?? null, labels: !!before.mediaSequence?.label };
}
/** Before 또는 After 사진을 바꾼다 (Title 장면은 After를 따른다). 프로젝트에 있는 사진만 */
export function setBeforeAfterPhoto(s: ProjectSnapshot, which: 'before' | 'after', assetId: string): OpResult {
  const p = beforeAfterOf(s); if (!p) return { ok: false, reason: 'not-found' };
  if (!s.assets.some((a) => a.id === assetId && a.kind === 'image')) return { ok: false, reason: 'not-found' };
  const patch: Record<string, Partial<Scene>> = which === 'before' ? { [p.before.id]: { assetRefs: [assetId] } } : { [p.after.id]: { assetRefs: [assetId] }, ...(p.title ? { [p.title.id]: { assetRefs: [assetId] } } : {}) };
  return relayout(s, patch);
}
/** Before와 After를 서로 바꾼다 (둘 다 있을 때) */
export function swapBeforeAfter(s: ProjectSnapshot): OpResult {
  const p = beforeAfterOf(s); if (!p?.beforeId || !p.afterId) return { ok: false, reason: 'not-found' };
  return relayout(s, { [p.before.id]: { assetRefs: [p.afterId] }, [p.after.id]: { assetRefs: [p.beforeId] }, ...(p.title ? { [p.title.id]: { assetRefs: [p.beforeId] } } : {}) });
}
export function setBeforeAfterLabels(s: ProjectSnapshot, on: boolean): OpResult {
  const p = beforeAfterOf(s); if (!p) return { ok: false, reason: 'not-found' };
  const mk = (l: 'before' | 'after'): Partial<Scene> => ({ ...(on ? { mediaSequence: { hz: 1, blend: false, label: l } } : { mediaSequence: undefined }) });
  const scenes = s.scenes.map((x) => {
    if (x.id !== p.before.id && x.id !== p.after.id) return x;
    const { mediaSequence: _m, ...rest } = x; void _m;
    return { ...rest, ...(mk(x.id === p.before.id ? 'before' : 'after')) } as Scene;
  });
  return { ok: true, snapshot: { ...s, scenes } };
}

/**
 * 프로젝트의 사진 자산 id (템플릿 만들기 · 갤러리 잠금이 같이 쓴다 — applyTemplate의 규칙): 얹은 그림(로고)으로만 쓰는 사진은 빼고,
 * 날짜가 있는 사진(Build Log)이 있으면 그것만 (날짜 없는 작품 사진이 섞이면 Day 글자를 못 쓴다). 영상에서 뺀 사진도 자산이라 세어서 다시 넣을 수 있다
 */
export function projectPhotoIds(s: Pick<ProjectSnapshot, 'assets' | 'scenes' | 'tracks'>): string[] {
  const inScenes = new Set(s.scenes.flatMap((sc) => sc.assetRefs));
  const overlayOnly = new Set(s.tracks.flatMap((t) => (t.type === 'overlay' ? t.clips.map((c) => c.assetId) : [])).concat(backgroundImageIds(s)).filter((id): id is string => !!id && !inScenes.has(id)));
  const stills = s.assets.filter((a) => a.kind === 'image' && !overlayOnly.has(a.id));
  return (stills.some((a) => a.date) ? stills.filter((a) => a.date) : stills).map((a) => a.id);
}

/** 프로젝트에 새로 든 사진(Build Log에서 더한 것)을 자산 목록에 올린다 (이미 있으면 그대로). 날짜는 글 날짜 — Day n을 센다 */
export function addPhotoAssets(s: ProjectSnapshot, photos: { id: string; date?: string | null }[]): OpResult {
  const have = new Set(s.assets.map((a) => a.id));
  const fresh: AssetRef[] = photos.filter((p) => !have.has(p.id)).map((p) => ({ id: p.id, kind: 'image', ...(p.date ? { date: p.date } : {}) }));
  return { ok: true, snapshot: fresh.length ? { ...s, assets: [...s.assets, ...fresh] } : s };
}

/** 한 프로젝트가 가진 사진 수로 템플릿을 고를 수 있는지 (갤러리 잠금 · 못 고르는 까닭 "Needs {n} photos") */
export const photoTemplateAvailable = (slug: PhotoTemplateSlug, photos: number): { ok: true } | { ok: false; need: number } =>
  photos >= photoTemplateMin(slug) ? { ok: true } : { ok: false, need: photoTemplateMin(slug) };

export { SCENE_LIMITS };
