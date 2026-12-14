// Quick "Camera" 도크 (D15 옵션 C)의 순수 판단 — 어느 시점에 주황 점이 붙는지 · 어떤 단추가 켜지는지 · 도크가 차지할 높이 · 조작 안내를 아직 보일지.
// 화면(quick/CameraView.tsx CameraDock · QuickPreview · EditorShell)은 이것을 그대로 읽는다. 숫자는 CAMERA_DOCK_CONFIG (TBD)
import { CAMERA_DOCK_CONFIG } from '../media-direction-config';
import { detailSlots, groupKey } from './director';
import type { CameraCutState, CameraViewSide } from './camera-view-edit';
import type { ProjectSnapshot } from './schema';

const D = CAMERA_DOCK_CONFIG;

/** 조작 안내를 닫았다고 기억한 값 */
export const CAMERA_TIP_DONE = 'done';
/** 안내를 보일지: 기억한 값이 닫음이 아니면 (읽지 못한 null도 보인다 — 기억을 못 하는 브라우저에서는 열 때마다 한 번 보인다) */
export const cameraTipOn = (stored: string | null | undefined): boolean => stored !== CAMERA_TIP_DONE;

/** 시점 하나를 사람이 정했나 — 이름 옆 주황 점. Fine-tune 키프레임이 이기는 컷은 점이 없다 */
export const viewIsSet = (st: Pick<CameraCutState, 'state' | 'start' | 'end'>, side: CameraViewSide): boolean =>
  st.state !== 'keyframes' && (side === 'start' ? st.start.custom : st.end.custom);

export type DockControls = {
  locked: boolean;
  /** 세그먼트 · 되돌리기 · 모델 맞추기가 눌릴 수 있나 (키프레임 잠금이면 아니다) */
  canPick: boolean;
  /** Reset to auto: 고른 시점이 직접 정한 것일 때만 */
  canReset: boolean;
  canFit: boolean;
  /** 카메라가 모델 안 · 화면 밖이라 Needs a look — Fit model의 테두리를 경고색으로 */
  fitWarn: boolean;
  dots: Record<CameraViewSide, boolean>;
};
export function dockControls(st: Pick<CameraCutState, 'state' | 'problem' | 'start' | 'end'>, side: CameraViewSide): DockControls {
  const locked = st.state === 'keyframes';
  const err = st.state === 'error' ? st.problem : null;
  return {
    locked, canPick: !locked, canReset: !locked && viewIsSet(st, side), canFit: !locked,
    fitWarn: !locked && (err === 'inside-model' || err === 'off-frame'),
    dots: { start: viewIsSet(st, 'start'), end: viewIsSet(st, 'end') },
  };
}

/** 칩 줄에 보일 디테일 칸: 켜져 있거나 이 시점이 고른 것 (모델 전체 칩은 화면이 따로 붙인다) */
export function dockSlots(s: ProjectSnapshot, current: { key: string } | null) {
  return detailSlots(s).filter((x) => x.chosen && (x.on || groupKey(x.chosen.targetIds) === current?.key));
}
/** 이 컷에 칩 줄이 나올 수 있나 — 시작 · 끝 어느 쪽이든 (시점을 바꿔도 도크 높이가 변하지 않게 컷 단위로 본다) */
export const dockHasChips = (s: ProjectSnapshot, st: Pick<CameraCutState, 'start' | 'end'>): boolean =>
  dockSlots(s, st.start.detail).length > 0 || dockSlots(s, st.end.detail).length > 0;

/** 도크 줄 나눔: wide = 한 줄, narrow = 세그먼트 줄 + (단추 셋 · Done) 줄, tiny = 세그먼트 · 단추 셋 · Done 세 줄 */
export type DockLayout = 'wide' | 'narrow' | 'tiny';
/** 도크 폭(px — 영상 칸 폭에서 양쪽 가장자리를 뺀 것)으로 줄 나눔을 정한다 */
export const dockLayout = (dockWidthPx: number): DockLayout => (dockWidthPx < D.desktop.tinyPx ? 'tiny' : dockWidthPx < D.desktop.narrowPx ? 'narrow' : 'wide');

/**
 * 도크가 차지하는 높이(px) — 편집을 여는 순간부터 닫을 때까지 같다.
 * 데스크톱: 조작 안내 · 경고 · 잠금 설명이 같이 쓰는 한 줄은 늘 비워 두고, 칩 줄은 이 컷에 칩이 있을 때만 더한다. 도크가 좁으면(layout) 컨트롤 줄이 둘 · 셋이 된다.
 * 폰: 영상 밑 시트 전체 (위아래 안쪽 여백 포함). 안내 줄은 영상 위에 뜨므로 자리를 비우지 않는다 — 칩 줄만 더한다
 */
export function dockHeightPx(phone: boolean, chips: boolean, layout: DockLayout = 'wide'): number {
  if (!phone) {
    const d = D.desktop; const extra = 1 + (chips ? 1 : 0);
    const controls = d.controlsPx + (layout === 'wide' ? 0 : (layout === 'narrow' ? 1 : 2) * (d.gapPx + d.buttonPx));
    return controls + extra * (d.extraRowPx + d.gapPx);
  }
  const p = D.phone;
  return p.padPx * 2 + p.segmentPx + p.gapPx + p.iconRowPx + (chips ? p.extraRowPx + p.extraGapPx : 0);
}
/** 영상 칸(QuickPreview)이 도크 몫으로 떼어 둘 높이: 도크 + 영상과 도크 사이 (데스크톱) */
export const dockSpacePx = (chips: boolean, layout: DockLayout = 'wide'): number => dockHeightPx(false, chips, layout) + D.desktop.aboveGapPx;
