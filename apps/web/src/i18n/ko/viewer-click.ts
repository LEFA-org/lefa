// 3D 뷰어: 모드 전환 없이 끌면 돌고, 브릭을 누르면 부품 정보와 댓글 달기가 뜬다 (ko) — components/ModelStage 안내 줄
import type { Catalog } from '..';

export const viewerClick: Catalog = {
  'Drag to rotate · Click a brick to see it or comment': '드래그해서 돌리기 · 브릭을 눌러 살펴보거나 댓글 달기',
  'Drag to rotate · Click a part to see what it is': '드래그해서 돌리기 · 부품을 눌러 무엇인지 보기',
};
