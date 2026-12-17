// Media Lab 이미지 모드 · 3D 소스의 시점(View): 카메라 각도 칩 3개 + 모델 크기 슬라이더. 영어 문장이 키 (영어 카탈로그는 없다)
// 'View' · 'Level'은 다른 화면에도 있는 영어라 맥락을 붙인다. 'Angle'은 기존 키를 그대로 쓴다
import type { Catalog } from '..';

export const mediaImageCamera: Catalog = {
  'View|camera': '시점',
  'Low|camera angle': '아래에서',
  'Level|camera angle': '수평',
  'Above|camera angle': '위에서',
  'The image shows this side, seen at an angle.': '이미지가 이쪽을 비스듬히 보여 줘요.',
  'Size in frame': '화면 속 크기',
};
