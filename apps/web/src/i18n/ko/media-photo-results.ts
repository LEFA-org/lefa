// Photo Mode · 촬영 결과 보관 · 작품에 사용 (S-B): 서버(lib/photo-results)가 돌려주는 영어 문장을 옮긴다. 화면 문구는 촬영 화면(S-D) · 작품에 사용(S-E)이 따로 더한다
import type { Catalog } from '..';

export const mediaPhotoResults: Catalog = {
  'We couldn’t find that photo.': '그 사진을 찾을 수 없어요.',
  'We couldn’t find that work.': '그 작품을 찾을 수 없어요.',
  'That photo can’t be saved. Try taking it again.': '이 사진은 저장할 수 없어요. 다시 찍어 주세요.',
  'The shot settings can’t be saved. Try taking it again.': '촬영 설정을 저장할 수 없어요. 다시 찍어 주세요.',
  'That version of the model isn’t available. Reload and try again.': '이 모델 버전은 쓸 수 없어요. 새로 고친 뒤 다시 시도해 주세요.',
  'We couldn’t read the photo. Try taking it again.': '사진을 읽을 수 없어요. 다시 찍어 주세요.',
  'This photo is larger than 20 MB, so it can’t be saved.': '이 사진은 20 MB보다 커서 저장할 수 없어요.',
  'This photo is too large to save. Take it again at a smaller size.': '이 사진은 너무 커서 저장할 수 없어요. 더 작은 크기로 다시 찍어 주세요.',
  'The photo’s size doesn’t match the shot settings. Try taking it again.': '사진 크기가 촬영 설정과 달라요. 다시 찍어 주세요.',
  'A transparent photo has to be a PNG.': '투명한 사진은 PNG로만 저장할 수 있어요.',
  'You can keep up to {max} photos for each work. Delete one you don’t need to take another.': '작품마다 사진을 {max}장까지 보관할 수 있어요. 필요 없는 사진을 지운 뒤 다시 찍어 주세요.',
  'This photo is used in your work. Remove it from the work first.': '이 사진은 작품에서 쓰고 있어요. 먼저 작품에서 빼 주세요.',
  'Choose the photos to use.': '쓸 사진을 골라 주세요.',
  'Choose how to use the photo.': '사진을 어떻게 쓸지 골라 주세요.',
  'Choose one photo for the cover.': '표지로 쓸 사진을 한 장만 골라 주세요.',
  'This photo’s image is gone, so it can’t be used. Take it again.': '이 사진의 이미지 파일이 없어져서 쓸 수 없어요. 다시 찍어 주세요.',
  'This work has room for {room} more photos (up to {max}).': '이 작품에는 사진을 {room}장 더 넣을 수 있어요 (최대 {max}장).',
};
