// Media Lab 템플릿 개편 S2 (ko) — Make it yours 5묶음(Look · Motion · Highlights · Audio · Logo & ending)과 폰 시트: components/media/editor-shell/makeit-v3.tsx
import type { Catalog } from '..';

export const mediaTplv3Shell: Catalog = {
  // 묶음 이름 · 요약
  Highlights: '하이라이트', 'Logo & ending': '로고와 엔딩', 'Also in this video': '영상에 함께 들어가는 것',
  'Your logo': '내 로고', 'No logo yet': '아직 로고 없음', 'Camera path and photos': '카메라 경로와 사진', 'ending on': '엔딩 켬', 'ending off': '엔딩 끔', 'effects on': '효과음 켬', 'effects off': '효과음 끔',
  'No close-ups in this template': '이 템플릿에는 클로즈업이 없어요',
  'This template picks the close-ups for you. Model Tour lets you choose them.': '이 템플릿이 클로즈업을 알아서 골라요. 직접 고르려면 Model Tour를 써 보세요.',
  'This template has no close-ups. Model Tour lets you choose them.': '이 템플릿에는 클로즈업이 없어요. 직접 고르려면 Model Tour를 써 보세요.',
  // Look · Mood
  Mood: '분위기', Default: '기본', Recommended: '추천', Midnight: '미드나잇', Pure: '퓨어', Motorsport: '모터스포츠', 'Golden Hour': '골든 아워', Industrial: '인더스트리얼',
  'Midnight: Deep dark backdrop, cool rim light. Changes the backdrop and light. Text and camera stay with Style.': '미드나잇: 깊고 어두운 배경에 차가운 림 라이트예요. 배경과 빛만 바뀌고, 글자와 카메라는 스타일을 따라요.',
  'Pure: Clean white backdrop, soft even light. Changes the backdrop and light. Text and camera stay with Style.': '퓨어: 깨끗한 흰 배경에 부드럽고 고른 빛이에요. 배경과 빛만 바뀌고, 글자와 카메라는 스타일을 따라요.',
  'Motorsport: Bold red backdrop, hard side light. Changes the backdrop and light. Text and camera stay with Style.': '모터스포츠: 선명한 붉은 배경에 강한 측면 빛이에요. 배경과 빛만 바뀌고, 글자와 카메라는 스타일을 따라요.',
  'Golden Hour: Warm backdrop, low sun. Changes the backdrop and light. Text and camera stay with Style.': '골든 아워: 따뜻한 배경에 낮게 깔리는 햇빛이에요. 배경과 빛만 바뀌고, 글자와 카메라는 스타일을 따라요.',
  'Industrial: Grey concrete backdrop, flat light. Changes the backdrop and light. Text and camera stay with Style.': '인더스트리얼: 회색 콘크리트 배경에 평평한 빛이에요. 배경과 빛만 바뀌고, 글자와 카메라는 스타일을 따라요.',
  'The template’s own backdrop and light.': '템플릿 원래의 배경과 빛이에요.',
  'A mood sets the light. Pick a light here to replace it.': '분위기가 빛을 정해요. 여기서 빛을 고르면 그것으로 바뀌어요.',
  'Mood: {name}': '분위기: {name}', 'Mood removed': '분위기를 뺐어요',
  'Keep yours, or use the mood’s for those too?': '직접 고른 것은 그대로 둘까요, 분위기의 값으로 바꿀까요?', 'Use the mood’s': '분위기의 값 쓰기',
  // Motion
  Feel: '움직임 느낌', Smooth: '부드럽게', Dynamic: '다이내믹', Aggressive: '강렬하게',
  'Slow, gentle camera moves.': '느리고 부드러운 카메라예요.', 'Lively camera moves.': '활기 있는 카메라예요.', 'Big, fast camera moves.': '크고 빠른 카메라예요.',
  'Feel: {name}': '움직임 느낌: {name}', Variant: '변형', 'Variant: {name}': '변형: {name}', 'This template': '이 템플릿',
  'Recommended: {list}': '추천: {list}', 'Reset|template': '되돌리기', 'Back to the template’s look and moves': '템플릿 원래의 모습과 움직임으로 돌아갔어요',
  'Staged build': '연출용 조립', 'Your file has no build steps, so this shows the look, not the real order. The video does not say so.': '파일에 조립 단계가 없어서, 실제 순서가 아니라 모양만 나와요. 영상에는 이 말이 들어가지 않아요.',
  // Audio
  'Sound effects': '효과음', 'Clicks, whooshes and impacts, made on this device to match each move.': '딸깍, 휙, 쿵 같은 소리를 이 기기에서 움직임에 맞춰 만들어요.', 'Effects volume': '효과음 크기',
  // Logo & ending
  'Your logo sits over the video.': '로고는 영상 위에 얹혀요.', 'A logo is optional. Add one and it sits over the video.': '로고는 꼭 필요하지 않아요. 올리면 영상 위에 얹혀요.',
  'Check the front': '앞면 확인해 주세요',
  '“Made with LEFA” ending is on': '“Made with LEFA” 엔딩이 켜져 있어요', '“Made with LEFA” ending is off': '“Made with LEFA” 엔딩이 꺼져 있어요',
  'Adds {n} s to the end of the video. Change it in Export.': '영상 끝에 {n}초가 더해져요. 내보내기에서 바꿀 수 있어요.',
  'Add it from Export. It adds {n} s to the end of the video.': '내보내기에서 켤 수 있어요. 영상 끝에 {n}초가 더해져요.',
  'Advanced: timeline, camera keyframes, light and each text clip.': '고급: 타임라인, 카메라 키프레임, 빛, 글자 하나하나를 고쳐요.',
  'Open the Template tab and tap a card to start. Every card shows your own model.': 'Template 탭을 열고 카드를 눌러 시작해요. 카드마다 내 모델이 나와요.',
  'Template, Look, Motion, Audio, More': 'Template, Look, Motion, Audio, More',
  'Each tab opens a sheet. Highlights, Logo & ending, Text and Format are under More.': '탭마다 시트가 열려요. 하이라이트, 로고와 엔딩, 글자, 형식은 More 안에 있어요.',
};
