// Media Lab v2 · 비율별 글자 자리 · 얹은 것 · 얼린 내보내기 판 (ko) — 편집기 위 막대 Shape · ElementsDrawer · 내보내기 작업 화면 · lib/media-export-jobs
import type { Catalog } from '..';

export const mediaW2c: Catalog = {
  // 편집기 위 막대: 보며 고치는 비율
  'Shape to preview': '미리 볼 화면 비율',
  '{aspect} (project)': '{aspect} (편집 작업)',
  'You’re looking at the {aspect} version. Text and elements you move here change only in {aspect}.': '지금 {aspect} 화면을 보고 있어요. 여기서 옮기는 글자와 요소는 {aspect} 화면에서만 바뀌어요.',
  'Reset for this shape': '이 비율 자리 되돌리기',
  'Back to {aspect}': '{aspect} 화면으로 돌아가기',
  // Elements: 나타나기 · 사라지기
  None: '없음',
  // 내보내기 작업 화면 (얼린 판)
  'Made from version {n} of this project': '이 편집 작업의 {n}번째 버전으로 만들었어요',
  'The project has changed since then.': '그 뒤에 편집 작업이 바뀌었어요.',
  'The project has changed since then. Try again makes this version again, using the new file where you replaced one that failed.': '그 뒤에 편집 작업이 바뀌었어요. ‘다시 시도’를 누르면 이 버전으로 다시 만들고, 실패한 파일을 바꿨다면 그 자리에는 새 파일을 써요.',
  'Open the project as it is now': '지금 편집 작업 열기',
  // 내보내기 시작 오류
  'Something in this project can’t be exported. Open it in the editor and check it.': '이 편집 작업에 내보낼 수 없는 부분이 있어요. 편집기에서 열어 확인해 주세요.',
  'This project is too large to export.': '이 편집 작업은 너무 커서 내보낼 수 없어요.',
};
