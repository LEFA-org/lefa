// 사진·3D 탭 구역 나누기 (D31): 사진 / 3D 모델 두 구역, 촬영한 사진 선반, 방문자용 3D 표시 한 카드. 표지 용어는 앱의 `표지`
import type { Catalog } from '..';

export const studioShowcaseSections: Catalog = {
  Photos: '사진',
  'Cover: {name}': '표지: {name}',
  'Cover and gallery · {n}': '표지와 갤러리 · {n}개',
  'More actions for {name}': '{name} 더 보기',
  'To 3D model': '3D 모델로',
  'Shots from the model: {n} · in the gallery: {m}': '모델에서 찍은 사진 {n}장 · 갤러리에 쓴 것 {m}장',
  'No 3D model yet': '아직 3D 모델이 없어요',
  'Add one so visitors can turn it around, and so you can take photos of it here.': '모델을 올리면 방문자가 돌려 볼 수 있고, 여기서 직접 사진도 찍을 수 있어요.',
  'Drag to turn, scroll to zoom. Shooting a picture doesn’t change the model.': '끌어서 돌리고 스크롤로 확대해요. 사진을 찍어도 모델은 바뀌지 않아요.',
  'Camera actions': '카메라 동작',
  'Use this angle as default view': '이 각도를 기본 시점으로',
  'More for the 3D view': '3D 보기 더 보기',
  'Photos you took': '촬영한 사진',
  'Photo you took {n}': '촬영한 사진 {n}',
  'In gallery': '갤러리에 씀',
  'Photos you take are kept here first. To use one as the cover or in the gallery, pick it.': '찍은 사진은 먼저 여기에 보관돼요. 표지나 갤러리에 쓰려면 사진을 골라 주세요.',
  'More details': '자세히',
  'This is how the 3D view looks on the work page. It is saved with the Save bar.': '작품 페이지에서 3D 보기가 이렇게 보여요. 아래 저장 막대로 함께 저장해요.',
  'Turn the model, then press Use this angle as default view under the viewer.': '모델을 돌린 뒤 뷰어 아래의 「이 각도를 기본 시점으로」를 눌러 주세요.',
  'Add a photo, or take one of your 3D model. The first one becomes the cover.': '사진을 올리거나 3D 모델에서 직접 찍어 보세요. 첫 사진이 표지가 돼요.',
  'Add a photo. The first one becomes the cover.': '사진을 올려 보세요. 첫 사진이 표지가 돼요.',
  'No photos yet. Your cover stays as it is; photos you take can join the gallery or replace the cover later.': '아직 사진이 없어요. 표지는 그대로 두고, 찍은 사진은 나중에 갤러리에 넣거나 표지로 바꿀 수 있어요.',
  'No photos yet. Turn the model to a good angle and press Shoot from this angle. You can use the photo as the cover.': '아직 사진이 없어요. 모델을 보기 좋은 각도로 돌린 뒤 ‘이 각도로 촬영’을 눌러 보세요. 그 사진을 표지로 쓸 수 있어요.',
  'Change the cover': '표지 바꾸기',
};
