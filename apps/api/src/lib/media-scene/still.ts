// 이미지 모드 (Media 이미지 모드 — 계약 §2): 이미지 프로젝트 = 길이가 가장 짧은(minTotalSeconds) 한 장면. 스냅샷 모양은 영상과 같고 새 필드가 없다.
// 미리보기와 내보내기는 같은 evaluate(snapshot, STILL_FRAME)을 부른다 — 어느 쪽도 다른 프레임을 고르지 않는다
import { IMAGE_CAMERA_CONFIG } from '../media-image-camera-config';
import { DEFAULT_CAMERA_OPTIONS, DEFAULT_FPS, SCENE_LIMITS, secondsToFrames, type Clip, type MediaAspect, type ProjectSnapshot, type Track, type WorkInfo } from './schema';
import { createScene, emptySnapshot } from './ops';

/** 이미지로 그리는 프레임. 글자의 들어오는 움직임이 끝나기 전의 프레임은 쓰지 않는다 — 대신 stillNormalize가 글자 움직임을 없앤다 */
export const STILL_FRAME = 0;

/** 이미지 프로젝트의 길이 (초): 영상의 가장 짧은 길이 (SCENE_LIMITS) — 저장 때의 길이 검사와 같은 값 */
export const STILL_SECONDS = SCENE_LIMITS.minTotalSeconds;

/** 사진이 있으면 사진 한 장, 없고 모델이 있으면 모델의 정지 한 컷 (카메라가 돌지 않는다), 둘 다 없으면 빈 장면 */
export type StillSeed = { aspect: MediaAspect; photoAssetId: string | null; modelAssetId?: string | null; title: string | null; creator: string | null; fps?: number };

/** 이미지 프로젝트의 처음 모습: 사진 한 장(없으면 빈 장면), 움직임 · 전환 · 음원 없음 */
export function stillSnapshot(o: StillSeed): ProjectSnapshot {
  const fps = o.fps ?? DEFAULT_FPS;
  const work: Partial<WorkInfo> = { title: o.title, creator: o.creator };
  const base = emptySnapshot({ aspect: o.aspect, fps, seconds: STILL_SECONDS, work });
  const first = base.scenes[0]!;
  const still = { cameraTrack: { ...first.cameraTrack, preset: null }, mediaMotion: null };
  const scene = o.photoAssetId ? createScene({ ...first, ...still, kind: 'media', assetRefs: [o.photoAssetId] })
    : o.modelAssetId
      // 모델의 정지 한 컷: orbit이지만 도는 각도가 0도라 카메라가 서 있다 (영상 템플릿과 같은 구도 맞춤 — fill)
      ? createScene({ ...first, kind: 'model', assetRefs: [o.modelAssetId], cameraTrack: { preset: 'orbit', options: { ...DEFAULT_CAMERA_OPTIONS, fill: IMAGE_CAMERA_CONFIG.fill.initial, elevationDeg: IMAGE_CAMERA_CONFIG.angles.find((a) => a.id === IMAGE_CAMERA_CONFIG.defaultAngle)!.elevationDeg, turnDeg: 0 }, keyframes: [] }, mediaMotion: null })
      : createScene({ ...first, ...still, kind: 'media' });
  const assets = o.photoAssetId ? [{ id: o.photoAssetId, kind: 'image' as const }] : o.modelAssetId ? [{ id: o.modelAssetId, kind: 'model' as const }] : [];
  return { ...base, assets, scenes: [scene] };
}

/**
 * 이미지의 규칙에 맞는지: 장면 1개 · 길이 기본값 · 전환 cut · 모델 애니메이션 없음 · 음원 없음. 맞으면 빈 목록, 아니면 이유들.
 * 서버 저장이 이미지 프로젝트에서 한 번 더 부른다 (옛 탭 · 직접 호출이 장면을 늘려도 거절)
 */
export function checkStill(s: ProjectSnapshot): string[] {
  const out: string[] = [];
  if (s.scenes.length !== 1) out.push('An image has exactly one scene.');
  if (s.durationFrames !== secondsToFrames(STILL_SECONDS, s.fps)) out.push('An image has a fixed length.');
  const sc = s.scenes[0];
  if (sc && (sc.durationFrames !== s.durationFrames || sc.startFrame !== 0)) out.push('The scene must fill the image.');
  if (sc && sc.transition.type !== 'cut') out.push('An image has no transitions.');
  if (sc && sc.animationTracks.length) out.push('An image has no model animation.');
  if (s.tracks.some((t) => t.type === 'audio' || t.clips.some((c) => c.type === 'audio'))) out.push('An image has no sound.');
  return out;
}

/**
 * 이미지에서는 시간이 없다: 글자 · 얹은 그림은 장면 전체를 덮고 들어오고 나가는 움직임이 없다 (프레임 0에서 투명하지 않게).
 * 편집이 끝날 때마다 이것을 거치면 어떤 편집(새 글자, 템플릿 글자)도 STILL_FRAME에서 보인다. 이미 맞으면 같은 스냅샷을 돌려준다
 */
export function stillNormalize(s: ProjectSnapshot): ProjectSnapshot {
  const total = s.durationFrames; let changed = false;
  const fix = (c: Clip): Clip => {
    if (c.type === 'audio') return c;
    const flat = c.startFrame === 0 && c.durationFrames === total && c.inFrame === 0 && c.outFrame === total && c.fadeInFrames === 0 && c.fadeOutFrames === 0 && !c.textAnim;
    if (flat) return c;
    changed = true;
    const { textAnim: _drop, ...rest } = c; void _drop;
    return { ...rest, startFrame: 0, durationFrames: total, inFrame: 0, outFrame: total, fadeInFrames: 0, fadeOutFrames: 0 };
  };
  const tracks = s.tracks.map((t): Track => (t.type === 'audio' ? t : { ...t, clips: t.clips.map(fix) }));
  return changed ? { ...s, tracks } : s;
}
