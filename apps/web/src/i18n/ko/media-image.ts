// Media Lab v2 이미지 모드 (FT-MI-A1 · A1b · AM1 · B1 · C1 · C0 · D1) — 새 프로젝트 Type 단계 · 이미지 Setup · 이미지 편집기 · 이미지 내보내기 · 목록 카드
import type { Catalog } from '..';

export const mediaImage: Catalog = {
  // 새 프로젝트 1단계 Type (components/media/KindStep)
  'What do you want to make?': '무엇을 만들까요?',
  'Pick an image or a video. You can make the other one from the same work later.': '이미지와 영상 중에서 골라 주세요. 같은 작품으로 다른 쪽도 나중에 만들 수 있어요.',
  'Make one picture from a model or a photo, and save it as PNG or JPG.': '모델이나 사진으로 한 장의 그림을 만들고, PNG나 JPG로 받아요.',
  'Make a short video with scenes, text and music.': '장면, 글자, 음악을 넣은 짧은 영상을 만들어요.',
  'You choose these next': '이어서 정해요',
  'You choose these next · no length': '이어서 정해요 · 길이 없음',
  // Source (이미지는 사진 한 장)
  'A photo': '사진 한 장',
  'One photo of your real build. No 3D file needed.': '실물 작품 사진 한 장으로 시작해요. 3D 파일은 필요 없어요.',
  'Choose a photo': '사진 고르기',
  'A JPEG, PNG, WebP or GIF photo up to 20 MB.': 'JPEG, PNG, WebP, GIF 사진 한 장을 20MB까지 올릴 수 있어요.',
  'Only your own works are listed. A private work stays private: the image isn’t shared unless you choose to.': '내 작품만 보여요. 비공개 작품은 계속 비공개이고, 이미지는 직접 공개를 고르기 전에는 공유되지 않아요.',
  // Setup
  '{name} · Image': '{name} · 이미지',
  '{w} × {h} px': '{w} × {h}px',
  '{w} × {h} px · PNG or JPG': '{w} × {h}px · PNG나 JPG',
  'Next, you’ll finish the image in the editor.': '다음에는 편집기에서 이미지를 다듬어요.',
  // 서버가 돌려주는 거절 문장 (createProject)
  'Choose an image or a video.': '이미지와 영상 중에서 골라 주세요.',
  'An image starts from one photo. Videos and music files aren’t used.': '이미지는 사진 한 장으로 시작해요. 영상과 음악 파일은 쓰지 않아요.',
  'An image starts from one photo. Choose just one.': '이미지는 사진 한 장으로 시작해요. 한 장만 골라 주세요.',
  'Add one photo.': '사진을 한 장 넣어 주세요.',
  // 이미지 편집기 (FT-MI-B1 · AM1)
  'Layers': '레이어',
  'Pick a layer to edit it in the preview.': '레이어를 고르면 미리보기에서 바로 고칠 수 있어요.',
  'No text yet. Turn it on under Words.': '아직 글자가 없어요. 글자 묶음에서 켜 보세요.',
  'Replace photo': '사진 바꾸기',
  'Export image': '이미지 내보내기',
  '{ratio} · {w} × {h} px': '{ratio} · {w} × {h}px',
  'Photo and logo': '사진과 로고',
  'Make your image': '이미지 꾸미기',
  'These words change this image only. Click a line in the preview to edit, move or delete it.': '이 글자는 이 이미지에만 적용돼요. 미리보기에서 글자를 눌러 고치거나 옮기거나 지울 수 있어요.',
  'Your logo sits over the image. Add one, or use a brand preset in Look.': '로고는 이미지 위에 얹혀요. 로고를 올리거나 모양 묶음에서 브랜드 프리셋을 써 보세요.',
  'The safe zone is for 9:16 images.': '안전 영역은 9:16 이미지에서만 쓸 수 있어요.',
  // 이미지 내보내기 (FT-MI-C1)
  'The image is made on this device from your project. Nothing is uploaded.': '이미지는 이 기기에서 프로젝트 그대로 만들어져요. 서버로 올라가지 않아요.',
  // 목록 카드 · 개요 (FT-MI-D1)
  'Image project': '이미지 프로젝트',
};
