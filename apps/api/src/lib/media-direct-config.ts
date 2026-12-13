// Media Lab Fine-tune 슬라이스 B · 미리보기에서 직접 조작(크기 · 회전 · 붙기 · 손잡이)의 고정값 (FT-B01~B08 · BM01~BM04). 웹도 이 파일을 읽는다 (DB · node 모듈 금지).
// TBD = 사람이 정하지 않은 임시값 — 컴포넌트에 숫자를 박지 않는다
import { ELEMENT_CONFIG } from './media-scene/media-clip';
import { TEXT_EDIT_CONFIG } from './media-editor-text-config';

export const DIRECT_CONFIG = {
  /** 회전: 범위(도, 정규화 뒤) · 붙는 단위 (Alt = 자유) · 키보드 한 번 (Shift = 큰 걸음). TBD */
  rotation: { min: -180, max: 180, snapDeg: 15, keyDeg: 1, keyBigDeg: 15 },
  /** 붙기: 가운데선 · 안전영역선 · 화면 가장자리에 이만큼(미리보기 px) 안에서 붙는다 (Ctrl · ⌘ = 끄기). TBD */
  snapPx: 8,
  /** 손잡이: 보이는 크기 · 누르는 자리(폰은 44) · 둥근 회전 손잡이 · 회전 손잡이가 상자 위로 떨어진 거리 (px). TBD */
  handle: { visualPx: 8, touchPx: 32, phoneTouchPx: 44, rotateVisualPx: 24, rotateGapPx: 28 },
  /** 글자 크기 한도 (모서리 끌기 = 글자 크기): 지금 크기 칸의 16~200과 같은 값을 읽는다 · 키보드 Alt+↑↓ 한 걸음 (Shift = 큰 걸음, px).
   *  hitMinPx = 그려진 글자에 맞춘 누르는 자리의 가장 작은 폭 · 높이 (px — 한두 낱말 글자도 누를 수 있게. 폰은 손가락이라 조금 더) ·
   *  fitMarginPx = 글자를 옮기거나 키운 뒤 줄바꿈 폭이 안전영역을 넘으면 가장 긴 줄 + 이만큼(미리보기 px)까지만 좁힌다 (측정 오차로 줄바꿈이 바뀌지 않게). TBD */
  text: { hitMinPx: 16, phoneHitMinPx: 24, fitMarginPx: 4, minSize: TEXT_EDIT_CONFIG.size.min, maxSize: TEXT_EDIT_CONFIG.size.max, keySizeStep: 2, keySizeBigStep: 10, minWidth: 0.1 },
  /** 요소(로고 · 이미지 · 도형): 짧은 변에 대한 비율의 최소 · 최대 (지금 Elements 크기 한도) · 키보드 한 걸음 (비율). TBD */
  element: { min: ELEMENT_CONFIG.minSize, max: ELEMENT_CONFIG.maxSize, keyStep: 0.02, keyBigStep: 0.1 },
  /** 겹친 것을 다시 누르면 아래 것을 고른다 (TBD). 끌었다고 보는 거리 (px) */
  cycleOverlaps: true, dragThresholdPx: 3,
  /** 폰의 하단 툴바 칸 (px — 모두 44 이상) · 두 손가락 제스처는 이번에 넣지 않았다 */
  phoneToolbar: { cellW: 76, cellH: 56 },
} as const;
