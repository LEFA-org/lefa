// Media Lab v2 · Quick Create 빈 곳 (ko) — components/media/quick/{Storyboard,SizeInput,ChangeTemplate} · editor/TextPanel 크기 안내
import type { Catalog } from '..';

export const mediaW1c: Catalog = {
  // 목적 Blank (ChangeTemplate)
  'Start again from one plain scene?': '장면 하나로 다시 시작할까요?',
  'Starting blank keeps your content, and replaces the scenes with one plain scene.': '내용은 그대로 두고, 장면만 꾸밈 없는 장면 하나로 바꿔요.',
  'Start blank': '빈 장면으로 시작',
  'Started again from one plain scene': '장면 하나로 다시 시작했어요',
  // 크기 (SizeInput)
  Width: '폭', Height: '높이', Unit: '단위',
  'Size of the model': '모델 크기',
  'Typed in: {size}': '직접 넣은 크기: {size}',
  'Measured from the 3D model: {size}. Type it in to change it.': '3D 모델에서 잰 크기: {size}. 바꾸려면 직접 넣어 주세요.',
  'Not in your file. Type it in to show it.': '파일에 크기가 없어요. 직접 넣으면 영상에 나와요.',
  'Use the size from the 3D model': '3D 모델에서 잰 크기 쓰기',
  'Typed in for this project. Clear the boxes to use the size from the 3D model.': '이 프로젝트에서 직접 넣은 크기예요. 칸을 비우면 3D 모델에서 잰 크기를 써요.',
  'Measured from the 3D model. Type it in below to change it.': '3D 모델에서 잰 크기예요. 바꾸려면 아래에 직접 넣어 주세요.',
  'Type the size in below to show it. Until then the text stays hidden.': '아래에 크기를 넣으면 나와요. 그전에는 이 글자가 보이지 않아요.',
  // 스토리보드 (Storyboard)
  'Slow zoom in': '천천히 확대', 'Slow zoom out': '천천히 축소', Still: '멈춤',
  'Add a scene after this one': '이 장면 뒤에 장면 추가',
  'Settings for {name}': '{name} 설정',
  'Scene length': '장면 길이', Shorter: '짧게', Longer: '길게', Seconds: '초', seconds: '초',
  'From {min} to {max} seconds. The whole video gets longer or shorter with it.': '{min}초에서 {max}초까지예요. 영상 전체 길이도 같이 바뀌어요.',
  'Your own keyframes': '직접 만든 키프레임',
  'Picking a preset replaces the camera keyframes from the Advanced editor.': '프리셋을 고르면 고급 편집기에서 만든 카메라 키프레임이 바뀌어요.',
};
