// Media Lab v2 편집기 · 미리보기 뷰포트 도구 · 조명 · 부품 하나 강조 (ko) — components/media/editor/{ViewportTools,LightingControls,ModelPanel}
import type { Catalog } from '..';

export const mediaW1a: Catalog = {
  // 뷰포트 도구 (MLE01)
  'Orbit|tool': '돌리기', 'Select|tool': '고르기', 'Move|tool': '옮기기', Fit: '맞추기', 'Preview tools': '미리보기 도구',
  'Drag to turn the camera. Scroll to move closer. Letting go sets a camera keyframe at the playhead.': '끌어서 카메라를 돌려요. 스크롤하면 가까워져요. 손을 떼면 재생 위치에 카메라 키프레임이 생겨요.',
  'Click a part to pick it for a highlight.': '강조할 부품을 눌러 고르세요.',
  'Drag to slide the camera. Scroll to move closer. Letting go sets a camera keyframe at the playhead.': '끌어서 카메라를 옮겨요. 스크롤하면 가까워져요. 손을 떼면 재생 위치에 카메라 키프레임이 생겨요.',
  'Frame the whole model at the playhead. Sets a camera keyframe.': '재생 위치에서 모델 전체가 들어오게 맞춰요. 카메라 키프레임이 생겨요.',
  // 머리표 (MLE02 · MLE03)
  'Keyframe {i} of {n} · {time}': '키프레임 {i}/{n} · {time}', 'Assemble · {pct}% placed': '조립 · {pct}% 놓임',
  'Highlight · one part': '강조 · 부품 1개', 'Highlight · {n} parts': '강조 · 부품 {n}개',
  // 고른 부품
  'Picked: {name}': '고른 부품: {name}', 'Part picked': '부품을 골랐어요', 'Highlight this part': '이 부품 강조하기', 'Highlight this part instead': '이 부품으로 바꿔 강조하기', 'Clear the pick': '고르기 취소',
  // 미리보기 해상도
  'Preview · half resolution': '미리보기 · 절반 해상도', 'Preview · full resolution': '미리보기 · 전체 해상도', 'Preview quality': '미리보기 화질',
  Auto: '자동', 'Full resolution': '전체 해상도', 'Half resolution': '절반 해상도',
  // 조명 (ML-018)
  Lighting: '조명', 'Studio 3-point': '스튜디오 3점', Soft: '부드럽게', 'Top light': '위에서', Dramatic: '강하게', Flat: '고르게',
  Brightness: '밝기', 'Light direction': '빛 방향', '{n}° from the camera': '카메라에서 {n}°',
  '0° lights the model from the camera. The light turns with the camera, so the model stays lit the same way.': '0°는 카메라 쪽에서 비춰요. 빛이 카메라를 따라 돌아서 모델이 늘 같은 쪽으로 밝아요.',
  'Reset lighting': '조명 처음대로',
  // Model 패널 · 부품 하나 강조 (ML-016)
  'The part you picked': '고른 부품', 'To highlight one part, choose Select above the preview and click the part.': '부품 하나만 강조하려면 미리보기 위의 고르기를 누르고 그 부품을 누르세요.',
  'The chosen parts get an outline and stay bright while the rest dims.': '고른 부품에 테두리가 생기고 밝게 남아요. 나머지는 어둡게 해요.',
};
