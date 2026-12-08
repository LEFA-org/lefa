// Media Lab v2 편집기 · Scene 패널 · 왼쪽 레일 · 이름 바꾸기 · 내보내기 메뉴 (ko) — components/media/editor/{ScenePanel,Rail,ProjectBar}
import type { Catalog } from '..';

export const mediaEditorScene: Catalog = {
  // Scene 패널
  'Scene name': '장면 이름', Timing: '시간', 'Starts at': '시작', Shows: '보이는 것', 'A file that’s no longer here': '이제 없는 파일', 'Nothing yet': '아직 없음',
  '{name} v{n}': '{name} v{n}', 'A read-only copy of v{n}. Your work isn’t changed.': 'v{n}의 읽기 전용 사본이에요. 작품은 바뀌지 않아요.',
  'A read-only copy. Your work isn’t changed.': '읽기 전용 사본이에요. 작품은 바뀌지 않아요.',
  'This project has no 3D model or photos ready yet.': '이 프로젝트에는 아직 준비된 3D 모델이나 사진이 없어요.',
  'Template look': '템플릿 모습', 'Your own': '직접 고친 모습',
  'Uses the template’s background, camera move and transition for this scene only. Text, music and other scenes stay.': '이 장면에만 템플릿의 배경, 카메라 움직임, 전환을 써요. 글자, 음악, 다른 장면은 그대로예요.',
  Duration: '길이', 'Show the safe zone in this scene': '이 장면에서 안전 영역 보기',
  'Only changes the preview. It isn’t in the video.': '미리보기에만 보여요. 영상에는 들어가지 않아요.',
  'Turn on Safe zone above the preview first.': '먼저 미리보기 위의 안전 영역을 켜 주세요.',
  // 레일
  'Your text, music and photos stay when you change the template. You’ll be asked first.': '템플릿을 바꿔도 글자, 음악, 사진은 그대로예요. 바꾸기 전에 먼저 물어봐요.',
  'Your text, music and photos stay when you change the template. You can undo it.': '템플릿을 바꿔도 글자, 음악, 사진은 그대로예요. 바꾼 뒤에 되돌릴 수 있어요.',
  'Adding puts it in {scene}.': '넣으면 {scene}에 들어가요.', '3D model · read-only copy': '3D 모델 · 읽기 전용 사본', 'In this scene': '이 장면에 있음',
  'Add {name} to {scene}': '{name}을(를) {scene}에 넣기', 'Add to scene': '장면에 넣기',
  'How each scene comes in.': '장면마다 어떻게 들어오는지 골라요.', '{n}. {name}': '{n}. {name}', 'Add a second scene to choose how it comes in.': '장면을 하나 더 넣으면 들어오는 방식을 고를 수 있어요.',
  // 위 막대
  'Export options': '내보내기 방법', 'More ways to export': '다른 방법으로 내보내기', 'Export video': '영상 내보내기', 'Export this frame': '이 프레임을 이미지로 내보내기',
  'Save your changes first, then rename.': '먼저 바꾼 내용을 저장한 뒤 이름을 바꿔 주세요.',
  // 개요
  'Open editor': '편집기 열기',
};
