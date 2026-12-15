// Media Lab · 서브모델별 조립 방향 (ko) — components/media/quick/SubmodelDirections · editor-shell/build-section · editor/ModelDirections
// 흔한 낱말(자동 · 기본 · 방향)은 다른 화면과 겹치지 않게 'build' 맥락 열쇠(t.ctx)로 쓴다
import type { Catalog } from '..';

export const mediaSubdir: Catalog = {
  // 줄 머리 · 방향 이름
  'Auto|build': '자동', 'Default|build': '기본', 'Reset all|build': '모두 되돌리기',
  'Above|build': '위', 'Below|build': '아래', 'Left|build': '왼쪽', 'Right|build': '오른쪽', 'Front|build': '앞', 'Back|build': '뒤', 'Outward|build': '바깥쪽',
  'from the centre': '가운데에서',
  'Auto · {name}': '자동 · {name}',
  '{n} set by you': '직접 정한 것 {n}개',
  'Each submodel flies in from…': '서브모델이 날아오는 방향',
  'Customize per submodel': '서브모델마다 정하기',
  '{n} of {total} set': '{n}/{total} 정함',
  'Submodel {n}': '서브모델 {n}',
  'Set by you|build': '직접 정함',
  'Find a submodel': '서브모델 찾기',
  'No submodel has that name.': '그 이름의 서브모델이 없어요.',
  'Showing {n} of {total}. Scroll or search to find the rest.': '{n}개만 보이고 있어요(전체 {total}개). 나머지는 스크롤하거나 검색해 보세요.',
  '{name}: {direction}': '{name}: {direction}',
  '{name} flies in from…': '{name} · 날아오는 방향',
  'Pick where the part starts before it snaps into place.': '부품이 제자리에 붙기 전에 어디서 출발할지 골라요.',
  // 상태
  'Couldn’t read the submodels from your 3D model.': '3D 모델에서 서브모델을 읽지 못했어요.',
  'Reading submodels from your file…': '파일에서 서브모델을 읽는 중이에요…',
  'This model is one piece, so every brick flies in the same way. Nothing to customize.': '이 모델은 한 덩어리라서 모든 브릭이 같은 방식으로 날아와요. 따로 정할 것이 없어요.',
  'Order follows the file’s build steps. Direction only changes where each submodel comes from.': '순서는 파일의 조립 단계를 따라요. 방향은 각 서브모델이 어디서 날아오는지만 바꿔요.',
  'Turn on the visual build above to choose where each submodel flies in from.': '위의 ‘조립하는 모습 보여 주기’를 켜면 서브모델마다 날아오는 방향을 정할 수 있어요.',
  'Submodels you set keep their own direction.': '직접 정한 서브모델은 위 방향을 바꿔도 그대로 남아요.',
  'Some directions are for submodels this model does not have. Reset all clears them.': '이 모델에 없는 서브모델의 방향이 남아 있어요. ‘모두 되돌리기’를 누르면 지워져요.',
  // 모델 버전 바꾸기 확인 화면
  'Submodel directions you set go back to Default': '직접 정한 서브모델 방향이 기본으로 돌아가요',
  'Those submodels are not in the new version.': '새 버전에 없는 서브모델이에요.',
};
