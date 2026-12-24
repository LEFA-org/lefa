// Media Lab v2 편집기 · 오른쪽 패널(Inspector) 계약 (MLE01 ~ MLE05). 편집기 껍데기는 이 모양만 안다 — 패널은 스냅샷을 읽고 dispatch(op)로만 바꾼다.
// 바꾸는 법은 모두 media-scene/ops의 순수 함수(EditorOp → applyOp). 규칙을 어기면 바꾸지 않고 { ok: false, reason }을 돌려준다 (편집기가 알림을 띄운다)
import type { ComponentType } from 'react';
import {
  addClip, addScene, addTrack, duplicateScene, materializeCamera, moveClip, moveScene, removeClip, removeScene, setSceneDuration, splitClip, trimClip, updateClip, updateScene,
  type Bounds, type Box, type Clip, type MediaAspect, type ModelInfo, type OpError, type ProjectSnapshot, type Scene, type SceneKind, type Track,
} from '@api/lib/media-scene';
import { setAspectBox } from '@api/lib/media-scene/reflow';
import { markManual } from '@api/lib/media-scene/length-mode';
import { addMarker, cutClip, duplicateClip, hideClip, moveMarker, pasteClip, removeMarker, renameMarker, rippleDeleteClip, setTrackFlags } from '@api/lib/media-scene/timeline-ops';
import type { ProjectDetail } from '@api/lib/media-projects';
import { AudioPanel } from './AudioPanel';
import { TextPanel } from './TextPanel';

/** 편집 하나 (되돌리기 한 단계). coalesceKey가 같은 편집이 이어지면(슬라이더 끌기) 한 단계로 묶는다 */
export type EditorOp = { coalesceKey?: string } & (
  | { type: 'add-scene'; after?: string; kind?: SceneKind; durationFrames?: number; name?: string; assetRefs?: string[] }
  | { type: 'duplicate-scene'; sceneId: string }
  | { type: 'remove-scene'; sceneId: string }
  | { type: 'move-scene'; sceneId: string; toIndex: number }
  | { type: 'set-scene-duration'; sceneId: string; durationFrames: number }
  | { type: 'update-scene'; sceneId: string; patch: Partial<Omit<Scene, 'id' | 'order' | 'startFrame' | 'durationFrames'>> }
  | { type: 'materialize-camera'; sceneId: string; bounds?: Bounds }
  | { type: 'add-track'; trackType: Track['type']; name?: string }
  | { type: 'add-clip'; trackId: string; clip: Clip }
  | { type: 'remove-clip'; clipId: string }
  | { type: 'move-clip'; clipId: string; startFrame: number }
  | { type: 'trim-clip'; clipId: string; edge: 'start' | 'end'; frame: number }
  | { type: 'split-clip'; clipId: string; frame: number }
  | { type: 'update-clip'; clipId: string; patch: Parameters<typeof updateClip>[2] }
  /** 다른 비율을 보며 고친 클립 (ML-023): box는 그 비율의 따로 둔 자리로, 나머지는 클립에 (프로젝트 비율이면 update-clip과 같다) */
  | { type: 'update-clip-in'; clipId: string; aspect: MediaAspect; patch: Parameters<typeof updateClip>[2] }
  /** 그 비율의 자리 정하기 · 지우기(box = null — "Reset for this shape") */
  | { type: 'set-aspect-box'; clipId: string; aspect: MediaAspect; box: Box | null }
  /** 타임라인 조작 (슬라이스 A — media-scene/timeline-ops): 줄 잠금 · 숨김(음원 줄은 음소거) · 리플 삭제 · 앞/뒤 자르기 · 복제 · 붙여넣기 · 마커 */
  | { type: 'set-track'; trackId: string; patch: { locked?: boolean; hidden?: boolean } }
  | { type: 'ripple-delete-clip'; clipId: string }
  /** 폰의 "Show in the video": 이 클립만 숨기기 (다른 클립이 있으면 새 줄로 옮겨서) · 다시 보이기 */
  | { type: 'hide-clip'; clipId: string; hidden: boolean }
  | { type: 'cut-clip'; clipId: string; side: 'before' | 'after'; frame: number }
  | { type: 'duplicate-clip'; clipId: string }
  | { type: 'paste-clip'; clip: Clip; frame: number; sourceTrackId?: string; targetTrackId?: string }
  /** 마커: index = 프레임 순 목록(markersOf)의 자리 */
  | { type: 'add-marker'; frame: number; name?: string }
  | { type: 'move-marker'; index: number; frame: number }
  | { type: 'rename-marker'; index: number; name: string }
  | { type: 'remove-marker'; index: number }
  /** ops에 없는 순수 변환(remapFps · applyTemplate 등)의 결과를 통째로. 부르는 쪽이 validateSnapshot을 지킨다 */
  | { type: 'replace'; snapshot: ProjectSnapshot }
);

/** 새로 만든 것의 id (장면 · 트랙 · 나눈 클립 · 복제 · 붙여넣은 클립) — 편집기가 그것을 고른다. note = 했지만 알릴 것 (리플이 잠긴 클립 앞에서 멈췄다 · 그 프레임에 마커가 이미 있다) */
export type OpOutcome = { ok: true; snapshot: ProjectSnapshot; created?: string; note?: 'ripple-stopped' | 'marker-exists' } | { ok: false; reason: OpError; ids?: string[] };

/** 영상 전체 길이가 바뀌는 편집(장면 길이 · 장면 더하기 · 지우기 · 복제)은 길이 설정을 Manual로 바꾼다 — 칩으로 Auto · 목표를 다시 고르면 돌아간다 */
const manual = <R extends OpOutcome>(r: R): R => (r.ok ? { ...r, snapshot: markManual(r.snapshot) } : r);
export function applyOp(s: ProjectSnapshot, op: EditorOp): OpOutcome {
  switch (op.type) {
    case 'add-scene': { const r = addScene(s, op); return manual(r.ok ? { ...r, created: r.sceneId } : r); }
    case 'duplicate-scene': { const r = duplicateScene(s, op.sceneId); return manual(r.ok ? { ...r, created: r.sceneId } : r); }
    case 'remove-scene': return manual(removeScene(s, op.sceneId));
    case 'move-scene': return moveScene(s, op.sceneId, op.toIndex);
    case 'set-scene-duration': return manual(setSceneDuration(s, op.sceneId, op.durationFrames));
    case 'update-scene': return updateScene(s, op.sceneId, op.patch);
    case 'materialize-camera': return materializeCamera(s, op.sceneId, op.bounds);
    case 'add-track': { const r = addTrack(s, op.trackType, op.name); return r.ok ? { ...r, created: r.trackId } : r; }
    case 'add-clip': { const r = addClip(s, op.trackId, op.clip); return r.ok ? { ...r, created: op.clip.id } : r; }
    case 'remove-clip': return removeClip(s, op.clipId);
    case 'move-clip': return moveClip(s, op.clipId, op.startFrame);
    case 'trim-clip': return trimClip(s, op.clipId, op.edge, op.frame);
    case 'split-clip': { const r = splitClip(s, op.clipId, op.frame); return r.ok ? { ...r, created: r.newClipId } : r; }
    case 'update-clip': return updateClip(s, op.clipId, op.patch);
    case 'update-clip-in': {
      if (op.aspect === s.aspect || !op.patch.box) return updateClip(s, op.clipId, op.patch);
      // 다른 비율을 보며 옮긴 자리는 그 비율의 따로 둔 자리 — 프로젝트 비율 쪽 클립에 옮긴 표시(moved)를 붙이지 않는다 (그 비율의 자리는 그대로 템플릿 · 스타일을 따른다)
      const { box, moved: _moved, ...rest } = op.patch; void _moved;
      const r = Object.keys(rest).length ? updateClip(s, op.clipId, rest) : { ok: true as const, snapshot: s };
      return r.ok ? setAspectBox(r.snapshot, op.clipId, op.aspect, box) : r;
    }
    case 'set-aspect-box': return setAspectBox(s, op.clipId, op.aspect, op.box);
    case 'set-track': return setTrackFlags(s, op.trackId, op.patch);
    case 'ripple-delete-clip': return rippleDeleteClip(s, op.clipId);
    case 'hide-clip': return hideClip(s, op.clipId, op.hidden);
    case 'cut-clip': return cutClip(s, op.clipId, op.side, op.frame);
    case 'duplicate-clip': return duplicateClip(s, op.clipId);
    case 'paste-clip': return pasteClip(s, op.clip, { frame: op.frame, ...(op.sourceTrackId ? { sourceTrackId: op.sourceTrackId } : {}), ...(op.targetTrackId ? { targetTrackId: op.targetTrackId } : {}) });
    case 'add-marker': return addMarker(s, op.frame, op.name);
    case 'move-marker': return moveMarker(s, op.index, op.frame);
    case 'rename-marker': return renameMarker(s, op.index, op.name);
    case 'remove-marker': return removeMarker(s, op.index);
    case 'replace': return { ok: true, snapshot: op.snapshot };
  }
}

/** 고른 것: 장면 · 저장된 트랙의 클립 · 장면의 모델 애니메이션 */
export type EditorSelection =
  | { kind: 'scene'; id: string }
  | { kind: 'clip'; id: string; trackId: string }
  | { kind: 'animation'; id: string; sceneId: string }
  | null;

export const PANEL_TABS = ['scene', 'camera', 'model', 'text', 'audio'] as const;
export type PanelTab = (typeof PANEL_TABS)[number];
export const PANEL_LABEL: Record<PanelTab, string> = { scene: 'Scene', camera: 'Camera', model: 'Model', text: 'Text', audio: 'Audio' };

/** 패널이 받는 것 — 이 계약만 지키면 편집기 · 휴대폰 시트 어디에서든 그대로 들어간다 */
export type EditorPanelProps = {
  /** 지금 상태 (불변 — 바꾸지 말고 dispatch) */
  snapshot: ProjectSnapshot;
  /** 편집 하나 (되돌리기 한 단계, 자동 저장). 거절되면 { ok: false, reason } — 편집기가 이유를 알린다 */
  dispatch: (op: EditorOp) => OpOutcome;
  selection: EditorSelection;
  select: (s: EditorSelection) => void;
  /** 재생 헤드 (프로젝트 전역 프레임) — 키프레임 · "재생 헤드에서" 동작용 */
  frame: number;
  seek: (frame: number) => void;
  /** 프로젝트 파일 (이름 · 주소 · 모델 버전) — 스냅샷의 자산 id = 이 파일들의 id. 모델 파일의 id는 snapshot.assets의 'model' */
  project: Pick<ProjectDetail, 'id' | 'title' | 'aspect' | 'model' | 'assets'>;
  /** 모델 상자 (불러온 뒤에만 — 카메라 키프레임을 굳힐 때) */
  modelBounds: Bounds | null;
  /** 불러온 모델의 부품 · 서브모델 (불러온 뒤에만 — Model 패널의 서브모델별 방향 목록) */
  modelInfo?: ModelInfo | null;
  /** 모델을 읽지 못했다 (읽는 중 표시를 풀고 안내) */
  modelFailed?: boolean;
  /** 조립 재설계(MEDIA_ASSEMBLY_V1)가 켜졌는지 — 꺼져 있으면 조립 템플릿은 Template look 목록에 나오지 않는다 (지금 템플릿이 조립이면 남는다) */
  assemblyV1?: boolean;
  /** 휴대폰 시트 안이면 true (44px 목표 · 한 줄 배치) */
  compact: boolean;
  /** 토스트의 Undo: 지금 스냅샷이 expected(그 편집이 만든 것) 그대로일 때만 한 단계 되돌린다. 그사이 다른 편집이 있었으면 아무것도 하지 않고 false */
  undoIf?: (expected: ProjectSnapshot) => boolean;
  /** 보며 고치는 비율 (편집기 위 막대 Shape). 없으면 프로젝트 비율 — 다르면 글자 · 얹은 것의 자리는 그 비율의 따로 둔 자리로 간다 (update-clip-in) */
  aspect?: MediaAspect;
};

/** 탭마다 들어갈 패널. null이면 편집기가 비어 있는 자리(EditorPanel placeholder)를 그린다 — 다음 단계가 채운다 */
export const EDITOR_PANELS: Record<PanelTab, ComponentType<EditorPanelProps> | null> = {
  scene: null, camera: null, model: null,
  text: TextPanel,
  audio: AudioPanel,
};

// Scene 탭 (MLE01 Inspector · MLM03 카드) — 장면 이름 · 길이 · Source · Look · 전환 · 안전영역
import { ScenePanel } from './ScenePanel';
EDITOR_PANELS.scene = ScenePanel;
// MLE02 Camera · MLE03 Model (import는 여기 — 패널마다 한 줄씩 덧붙인다)
import { CameraPanel } from './CameraPanel';
import { ModelPanel } from './ModelPanel';
EDITOR_PANELS.camera = CameraPanel; EDITOR_PANELS.model = ModelPanel;
