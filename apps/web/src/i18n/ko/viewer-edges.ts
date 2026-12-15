// 3D 뷰어 보기 옵션 — 테두리 (Edges · VE01–VE07 · VM01–VM03) · 품질 (R5) (ko) — components/EdgesControl · ModelStage · Studio Showcase · 버전 비교
// 끔 · 또렷하게는 다른 화면의 Off(꺼짐) · Bold(굵게)와 뜻이 달라 '|edges' 문맥 키로 둔다
import type { Catalog } from '..';

export const viewerEdges: Catalog = {
  Edges: '테두리',
  'Off|edges': '끔',
  'Thin|edges': '얇게',
  'Bold|edges': '또렷하게',
  'Dark lines along each part’s hard edges.': '부품의 단단한 모서리를 따라 어두운 선을 그려요.',
  'Remembered on this device. The creator’s default is Off.': '이 기기에 기억돼요. 창작자가 정한 기본값은 ‘끔’이에요.',
  'Remembered on this device. The creator’s default is Thin.': '이 기기에 기억돼요. 창작자가 정한 기본값은 ‘얇게’예요.',
  'Remembered on this device. The creator’s default is Bold.': '이 기기에 기억돼요. 창작자가 정한 기본값은 ‘또렷하게’예요.',
  'Remembered on this device.': '이 기기에 기억돼요.',
  'Edges are off because this model is large.': '모델이 커서 테두리를 껐어요.',
  'Turn on anyway': '그래도 켜기',
  'Off automatically': '자동으로 꺼짐',
  'Edges for visitors': '방문자용 테두리',
  'The look visitors see first in the 3D view.': '방문자가 3D 보기에서 처음 보는 모습이에요.',
  'Visitors can still change it for themselves.': '방문자는 자기 기기에서 따로 바꿀 수 있어요.',
  'Default: Thin. Very large models turn edges off automatically.': '기본값은 ‘얇게’예요. 아주 큰 모델은 테두리가 자동으로 꺼져요.',
  'Applies to both versions, so you compare like with like.': '두 버전에 같이 적용돼서 같은 조건으로 비교할 수 있어요.',
  'Preview · Edges {level}': '미리보기 · 테두리 {level}',
  'Choose Off, Thin or Bold for edges.': '테두리는 끔, 얇게, 또렷하게 중에서 골라 주세요.',
  // 보기 옵션 (View options): 테두리와 함께 품질 (R5)을 고른다. Quality는 Media Lab의 '화질'과 뜻이 달라 '|viewer' 문맥 키
  'View options': '보기 옵션',
  'Quality|viewer': '품질',
  'Auto|quality': '자동',
  'Standard|quality': '표준',
  'Realistic|quality': '실감',
  'Realistic adds metal, rubber and rounded-edge highlights. It can be slower on older devices.': '‘실감’은 금속과 고무 질감, 둥근 모서리 반사를 더해서 오래된 기기에서는 느릴 수 있어요.',
  'Auto picks the best one for this device and model.': '‘자동’은 이 기기와 모델에 맞는 쪽을 골라요.',
  'Now: Standard': '지금은 표준이에요.',
  'Now: Realistic': '지금은 실감이에요.',
};
