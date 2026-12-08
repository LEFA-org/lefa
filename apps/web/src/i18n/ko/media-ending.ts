// Media Lab v2 · 엔딩 카드와 정직 규칙 (ko) — @api/lib/media-scene/ending · templates · visual-build · quality, lib/media/text-format, routes/studio-media-project-quick, editor/TextPanel · Timeline
import type { Catalog } from '..';

export const mediaEnding: Catalog = {
  // 엔딩 카드의 주소 줄 (영상은 링크를 걸 수 없어 글자로)
  'View on Lefa': 'Lefa에서 보기',
  'Work page': '작품 페이지',
  'Work page address': '작품 페이지 주소',
  'Shows the address of your work page once the work is public. Until then the text stays hidden.': '작품을 공개하면 작품 페이지 주소가 보여요. 그 전에는 이 글자가 숨어 있어요.',
  'The address of your public work page. A video can’t hold a link, so it shows as text.': '공개한 작품 페이지의 주소예요. 영상에는 링크를 걸 수 없어서 글자로 보여요.',
  // 조립 단계가 없는 모델: 외관 몽타주 · 보여주기용 조립
  'Without steps, this part shows the outside of the model instead. You can turn on a visual build, which shows the look, not the real order.': '조립 단계가 없으면 이 부분은 모델의 겉모습으로 넘어가요. 조립하는 모습을 켤 수도 있지만 실제 조립 순서는 아니에요.',
  Exterior: '외관',
  'Show a visual build (not the real order)': '조립하는 모습 보여 주기 (실제 순서는 아니에요)',
  'Visual build on': '조립하는 모습을 켰어요',
  'Visual build off': '조립하는 모습을 껐어요',
  'Bricks land from the bottom up. Your file has no build steps, so this shows the look, not the real order.': '브릭이 아래에서부터 쌓여요. 파일에 조립 단계가 없어서 실제 순서가 아니라 모습만 보여 줘요.',
  'Your file has no build steps, so this part shows the outside of the model instead of a made-up build.': '파일에 조립 단계가 없어요. 만든 순서를 지어낼 수는 없어서 모델의 겉모습을 보여 줘요.',
  // 품질 점검: 작품 정보와 다른 숫자 (권고만)
  '{label} doesn’t match the work’s details': '{label} 글자가 작품 정보와 달라요',
  'Text doesn’t match the work’s details': '글자가 작품 정보와 달라요',
  '“{claim}” differs from the part count in the work’s details ({value}). Use the real number, or show the part count instead.': '작품 정보의 부품 수와 다른 숫자가 있어요: “{claim}” (작품 정보: {value}개). 실제 숫자를 쓰거나, 부품 수 글자를 대신 보여 주세요.',
  '“{claim}” differs from the size in the work’s details ({value}). Use the real size, or show the size instead.': '작품 정보의 크기와 다른 숫자가 있어요: “{claim}” (작품 정보: {value}). 실제 크기를 쓰거나, 크기 글자를 대신 보여 주세요.',
};
