// Media Lab 이미지 모드 · 3D 소스의 시점(View): 카메라 각도 칩 3개 + 모델 크기 슬라이더. 영어 문장이 키 (영어 카탈로그는 없다)
// 'View' · 'Level'은 다른 화면에도 있는 영어라 맥락을 붙인다. 'Angle'은 기존 키를 그대로 쓴다
import type { Catalog } from '..';

export const mediaImageCamera: Catalog = {
  'View|camera': '視点',
  'Low|camera angle': '下から',
  'Level|camera angle': '水平',
  'Above|camera angle': '上から',
  'The image shows this side, seen at an angle.': '画像はこの面を斜めから映します。',
  'Size in frame': 'フレーム内のサイズ',
};
