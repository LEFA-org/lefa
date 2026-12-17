// Media Lab 이미지 모드 · 3D 소스의 "시점"(View) 고정값: 카메라 각도 칩 3개 + 모델 크기 슬라이더.
// 웹도 이 파일을 읽는다 (DB · node 모듈 금지). TBD = 사람이 정하지 않은 임시값 — 컴포넌트와 순수 함수에 숫자를 박지 않는다.
// 값은 장면의 cameraTrack.options(elevationDeg · fill)에 들어간다 (새 필드 · 마이그레이션 없음)
import { DIRECTION_CONFIG } from './media-direction-config';

export const IMAGE_CAMERA_CONFIG = {
  /** 각도 칩 (표시 순서 = 이 순서, 영어 이름이 번역 키). elevationDeg = 카메라 고도 (도, +는 위에서 내려다봄). TBD */
  angles: [
    { id: 'low', name: 'Low', elevationDeg: -10 },
    { id: 'level', name: 'Level', elevationDeg: 4 },
    { id: 'above', name: 'Above', elevationDeg: 15 },
  ],
  /** 새 이미지의 처음 각도 (예전 고정값과 같다 — 기존 이미지의 모습이 바뀌지 않는다) */
  defaultAngle: 'above',
  /** "Size in frame" 슬라이더: 모델이 안전영역을 채우는 비율(%) 범위와 단계. 처음 값은 영상 구도 맞춤과 같다 (DIRECTION_CONFIG.fill.target). TBD */
  fill: { minPct: 60, maxPct: 95, stepPct: 5, initial: DIRECTION_CONFIG.fill.target },
} as const;
