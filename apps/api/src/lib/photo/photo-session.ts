// 촬영 화면의 설정 한 벌 (S-D · PRD PM-03 ~ PM-08): 설정 값 · 구역별 초기화 · 투명 배경 잠금 · 초안(localStorage) · 뷰어와의 모양 변환 · 촬영 요청 만들기. 순수 — DB · node 모듈 · three 없음.
// 화면(apps/web/src/components/photo)이 이 파일만 부른다: 설정 규칙을 컴포넌트에 박지 않는다 (CLAUDE.md §3). 숫자 · 이름은 photo-look-config.ts (TBD)
import type { Bounds, Vec3 } from '../media-scene/schema';
import { compileLook, defaultLook, changeEnvironment, type CompiledLook } from './photo-look';
import { lensOf } from './photo-compose';
import { checkOutput, photoOutputSize, type PhotoSize } from './photo-output';
import {
  PHOTO_ASPECTS, PHOTO_CONFIG, PHOTO_ENVIRONMENTS, PHOTO_LENSES, PHOTO_MATERIALS, PHOTO_QUALITIES, PHOTO_SOLIDS,
  type PhotoAspect, type PhotoEnvironment, type PhotoLens, type PhotoMaterial, type PhotoQuality,
} from './photo-look-config';
import { SHOT_SNAPSHOT_VERSION, SHOT_SPACE, type ShotCamera, type ShotLook, type ShotSnapshot } from './shot-snapshot';

/** 촬영 설정 (S2): 환경 · 카메라(렌즈) · 브릭 표현 · 출력. guides = 삼분할 가이드 (결과 PNG에는 안 들어간다) */
export type PhotoSettings = { look: ShotLook; material: PhotoMaterial; lens: PhotoLens; aspect: PhotoAspect; quality: PhotoQuality; guides: boolean };
export const SETTING_SECTIONS = ['environment', 'camera', 'material', 'output'] as const;
export type SettingSection = (typeof SETTING_SECTIONS)[number];

export const defaultSettings = (): PhotoSettings => ({
  look: defaultLook('bright_studio'), material: PHOTO_CONFIG.defaultMaterial, lens: 'standard', aspect: 'current', quality: 'default', guides: false,
});

/** 구역의 처음 값과 다른가 (초기화 단추를 켤지) */
export function sectionChanged(s: PhotoSettings, section: SettingSection): boolean {
  const d = defaultSettings();
  switch (section) {
    case 'environment': return s.look.environment !== d.look.environment || s.look.brightness !== d.look.brightness || s.look.azimuthDeg !== d.look.azimuthDeg || s.look.shadow !== d.look.shadow || s.look.solid !== d.look.solid;
    case 'camera': return s.lens !== d.lens;
    case 'material': return s.material !== d.material;
    case 'output': return s.aspect !== d.aspect || s.quality !== d.quality || s.look.transparent !== d.look.transparent;
  }
}

/** 한 구역만 처음 값으로 (다른 구역은 건드리지 않는다). 환경 초기화는 투명 출력 옵션을 유지한다 (그 옵션은 출력 구역의 것) */
export function resetSection(s: PhotoSettings, section: SettingSection): PhotoSettings {
  const d = defaultSettings();
  switch (section) {
    case 'environment': return { ...s, look: { ...defaultLook('bright_studio', { transparent: s.look.transparent }) } };
    case 'camera': return { ...s, lens: d.lens };
    case 'material': return { ...s, material: d.material };
    case 'output': return { ...s, aspect: d.aspect, quality: d.quality, look: { ...s.look, transparent: false } };
  }
}

export const setEnvironment = (s: PhotoSettings, e: PhotoEnvironment): PhotoSettings => ({ ...s, look: changeEnvironment(s.look, e) });
/** 투명 배경: 바닥 · 그림자는 compileLook이 잠근다 (shadow 값은 보관 — 해제하면 그대로 돌아온다) */
export const setTransparent = (s: PhotoSettings, on: boolean): PhotoSettings => ({ ...s, look: { ...s.look, transparent: on } });
/** 바닥 그림자를 고를 수 있는가 (투명 배경이면 잠긴다) */
export const shadowLocked = (s: PhotoSettings): boolean => s.look.transparent;

// ── 초안 (P0: 브라우저 localStorage — 서버 초안은 P1). 모양이 틀리면 버린다 (모르는 값으로 화면을 망가뜨리지 않는다)
export const DRAFT_VERSION = 1 as const;
export const draftKey = (workId: string) => `lefa:photo-draft:${workId}`;
export type PhotoDraft = { v: typeof DRAFT_VERSION; workId: string; revisionId: string; settings: PhotoSettings };
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

export const serializeDraft = (workId: string, revisionId: string, settings: PhotoSettings): string => JSON.stringify({ v: DRAFT_VERSION, workId, revisionId, settings } satisfies PhotoDraft);

/** 저장한 초안 읽기. 다른 작품 · 다른 모델 버전 · 판이 다르거나 값이 이상하면 null (모델이 바뀌었으면 그 설정을 되살리지 않는다) */
export function parseDraft(raw: string | null | undefined, workId: string, revisionId: string): PhotoSettings | null {
  if (!raw) return null;
  let j: unknown; try { j = JSON.parse(raw); } catch { return null; }
  if (typeof j !== 'object' || j === null) return null;
  const d = j as Record<string, unknown>;
  if (d.v !== DRAFT_VERSION || d.workId !== workId || d.revisionId !== revisionId) return null;
  const s = d.settings as Record<string, unknown> | undefined; const l = s?.look as Record<string, unknown> | undefined;
  if (!s || !l) return null;
  if (!oneOf(PHOTO_ENVIRONMENTS, l.environment) || !isNum(l.brightness) || !isNum(l.azimuthDeg) || typeof l.shadow !== 'boolean' || typeof l.transparent !== 'boolean') return null;
  if (!(l.solid === null || oneOf(PHOTO_SOLIDS, l.solid))) return null;
  if (!oneOf(PHOTO_MATERIALS, s.material) || !oneOf(PHOTO_LENSES, s.lens) || !oneOf(PHOTO_ASPECTS, s.aspect) || !oneOf(PHOTO_QUALITIES, s.quality) || typeof s.guides !== 'boolean') return null;
  if (!PHOTO_CONFIG.qualities[s.quality].enabled) return null;
  const b = PHOTO_CONFIG.lighting;
  // 환경 · 단색은 서로 맞아야 한다 (solid 환경에만 단색이 있다). 밝기 · 방향은 범위로 붙잡는다
  const environment = l.environment;
  const look: ShotLook = {
    environment, solid: environment === 'solid' ? (l.solid ?? PHOTO_CONFIG.defaultSolid) : null,
    brightness: Math.min(b.intensity.max, Math.max(b.intensity.min, l.brightness)), azimuthDeg: Math.min(b.azimuthDeg.max, Math.max(b.azimuthDeg.min, l.azimuthDeg)), shadow: l.shadow, transparent: l.transparent,
  };
  return { look, material: s.material, lens: s.lens, aspect: s.aspect, quality: s.quality, guides: s.guides };
}

// ── 뷰어와의 모양 변환 (packages/viewer ShotCamera는 촬영 프레임 기준 fov · orthoHalfHeight, 앱의 ShotCamera는 mm 좌표 · 롤 · 투영)
export type ViewerShotCameraLike = { position: Vec3; target: Vec3; fov: number; roll?: number; projection?: 'perspective' | 'orthographic'; orthoHalfHeight?: number };

const r2 = (v: number) => Math.round(v * 100) / 100;
export function fromViewerCamera(v: ViewerShotCameraLike): ShotCamera {
  const ortho = v.projection === 'orthographic' && typeof v.orthoHalfHeight === 'number';
  return {
    position: [...v.position], target: [...v.target], rollDeg: r2(v.roll ?? 0),
    projection: ortho ? { kind: 'orthographic', height: Math.round(v.orthoHalfHeight! * 2 * 1000) / 1000 } : { kind: 'perspective', fovDeg: r2(v.fov) },
  };
}
export function toViewerCamera(c: ShotCamera): ViewerShotCameraLike {
  return c.projection.kind === 'orthographic'
    ? { position: [...c.position], target: [...c.target], fov: PHOTO_CONFIG.lenses.standard.fovDeg, roll: c.rollDeg, projection: 'orthographic', orthoHalfHeight: c.projection.height / 2 }
    : { position: [...c.position], target: [...c.target], fov: c.projection.fovDeg, roll: c.rollDeg, projection: 'perspective' };
}

/** 뷰어 setLook · captureShot의 look에 넘길 값 (packages/viewer PhotoLook과 같은 모양). 바닥을 껐으면 floor.visible false */
export type ViewerLookLike = {
  lights: CompiledLook['lights']; floor: { opacity: number; color: string; visible: boolean } | null; background: CompiledLook['paint']; quality: CompiledLook['viewerQuality'];
};
export function viewerLookOf(s: PhotoSettings, frontYawDeg: number | null = null): ViewerLookLike {
  const c = compileLook(s.look, s.material, frontYawDeg);
  const f = c.lights.floor;
  return { lights: c.lights, floor: c.floor.visible && f ? { opacity: f.opacity, color: f.color, visible: true } : { opacity: 0, color: '#000000', visible: false }, background: c.paint, quality: c.viewerQuality };
}

// ── 촬영 요청 (누른 순간의 장면): 설정 + 뷰어 카메라 → 저장할 ShotSnapshot
export type SnapshotInput = {
  settings: PhotoSettings; revisionId: string | null; frontYawDeg: number | null; bounds: Bounds | null;
  /** 촬영 프레임 기준 카메라 (뷰어 getShotCamera(ratio)) */
  camera: ShotCamera; /** 뷰어 장면 영역의 가로 / 세로 — 'current' 비율 */ hostRatio: number; focusPartId: string | null;
};
export function buildSnapshot(i: SnapshotInput): ShotSnapshot {
  const ratio = frameRatioOf(i.settings.aspect, i.hostRatio);
  return {
    v: SHOT_SNAPSHOT_VERSION, renderer: PHOTO_CONFIG.rendererVersion,
    model: { space: SHOT_SPACE, revisionId: i.revisionId, frontYawDeg: i.frontYawDeg, bounds: i.bounds ? { min: [...i.bounds.min], max: [...i.bounds.max] } : null },
    camera: i.camera, lens: i.camera.projection.kind === 'perspective' ? i.settings.lens : null,
    frame: { aspect: i.settings.aspect, ratio }, quality: i.settings.quality, look: { ...i.settings.look }, material: i.settings.material,
    focus: { partId: i.focusPartId }, effect: { kind: 'none' },
  };
}
const frameRatioOf = (a: PhotoAspect, host: number) => (a === 'current' ? Math.min(PHOTO_CONFIG.currentRatio.max, Math.max(PHOTO_CONFIG.currentRatio.min, host)) : PHOTO_CONFIG.ratios[a]);

/** 촬영 전 점검: 출력 크기 · 기기 한도. ok가 아니면 suggest(같은 비율의 더 낮은 품질)를 사용자 동의를 받아 권한다 */
export function planShot(s: PhotoSettings, hostRatio: number, caps: { maxSide?: number; maxPixels?: number } = {}): { size: PhotoSize; check: ReturnType<typeof checkOutput> } {
  return { size: photoOutputSize(s.aspect, s.quality, hostRatio), check: checkOutput(s.aspect, s.quality, caps, hostRatio) };
}

/** 추천 구도가 3개를 다 채우지 못했을 때 등 — 렌즈를 모르는 카메라(직교)는 렌즈 칸이 없다. 표시용 렌즈 */
export const lensOfCamera = (c: ShotCamera): PhotoLens | null => (c.projection.kind === 'perspective' ? lensOf(c.projection.fovDeg) : null);

/** 촬영 요청 id: 저장을 다시 시도해도 같은 값 (서버 멱등 키 — REQUEST_ID와 같은 글자). rand는 테스트가 바꿔 끼운다 */
export const newRequestId = (rand: () => string = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`)): string => `shot-${rand()}`;

// ── 촬영 진행 상태 (S3): 렌더 → 저장 → 저장됨 / 저장 실패. 순수 전이만 — 화면이 이것으로 단추를 정한다
export type ShotPhase =
  | { kind: 'idle' }
  | { kind: 'rendering' }
  | { kind: 'saving' }
  | { kind: 'saved'; resultId: string }
  | { kind: 'save_failed'; message: string; retryMaxLongSide: number | null }
  | { kind: 'render_failed'; code: string; suggest: PhotoQuality | null };
/** 렌더 중에는 새 촬영을 막는다 (중복 촬영 방지) — 저장 중 · 결과 확인 중에도 새 촬영은 S1로 돌아가서만 */
export const canStartShot = (p: ShotPhase): boolean => p.kind === 'idle' || p.kind === 'render_failed';
/** 작품에 쓸 수 있는가 — 저장된 뒤에만 */
export const canApply = (p: ShotPhase): boolean => p.kind === 'saved';
/** 나갈 때 경고할 미저장 결과가 있는가 (렌더 중 · 저장 중 · 저장 실패). 저장됨이면 없다 */
export const hasUnsavedShot = (p: ShotPhase): boolean => p.kind === 'rendering' || p.kind === 'saving' || p.kind === 'save_failed';
