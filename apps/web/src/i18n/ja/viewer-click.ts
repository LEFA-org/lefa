// 3D 뷰어: 모드 전환 없이 끌면 돌고, 브릭을 누르면 부품 정보와 댓글 달기가 뜬다 (ja) — components/ModelStage 안내 줄
import type { Catalog } from '..';

export const viewerClick: Catalog = {
  'Drag to rotate · Click a brick to see it or comment': 'ドラッグで回転 · ブロックをクリックして確認またはコメント',
  'Drag to rotate · Click a part to see what it is': 'ドラッグで回転 · パーツをクリックして確認',
};
