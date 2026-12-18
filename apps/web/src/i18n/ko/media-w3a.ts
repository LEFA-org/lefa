// Media Lab v2 · 저장해 둔 키트(옛 "브랜드 프리셋", W3A · ML-105) (ko) — components/media/{BrandPresets,BrandApply}, routes/studio-media-brands, 새 프로젝트 "Use a saved kit", 편집기 · Quick "Use this kit". 사용자에게는 "브랜드"라는 말을 쓰지 않는다 (처음 쓰는 사람에게 추상적이다) — 내부 식별자 brand는 그대로
import type { Catalog } from '..';

export const mediaW3a: Catalog = {
  // My Media › Saved kits
  'Saved kits': '저장해 둔 키트', 'Saved kit': '저장해 둔 키트', 'Your saved kits': '내 키트',
  'A saved kit keeps your logo and colours the same across videos and images. You can make a video without one.': '키트에 로고와 색을 저장해 두면 여러 영상과 이미지를 같은 모습으로 맞출 수 있어요. 키트가 없어도 영상은 만들 수 있어요.',
  'Optional: save your logo, colours and closing line once, then reuse them in every video.': '꼭 필요하지는 않아요. 로고, 색, 끝맺는 말을 한 번 저장해 두면 모든 영상에 다시 쓸 수 있어요.',
  'Save a new kit': '새 키트 저장하기', 'Edit saved kit': '키트 고치기', 'Save kit': '키트 저장',
  'Kit saved': '키트를 저장했어요', 'Kit updated': '키트를 고쳤어요',
  'No saved kits yet': '아직 저장한 키트가 없어요',
  'A saved kit keeps your logo, colours, text style and closing line. Use it in the editor or when you start a project. It’s optional.': '키트에는 로고, 색, 글자 모양, 끝맺는 말이 담겨요. 편집기에서나 새 편집 작업을 시작할 때 쓸 수 있고, 없어도 괜찮아요.',
  'You can keep up to {n} saved kits. Delete one to add another.': '키트는 {n}개까지 저장할 수 있어요. 하나를 지우고 더해 주세요.',
  'Delete {name}?': '“{name}” 키트를 삭제할까요?', 'Deleted {name}': '“{name}” 키트를 삭제했어요',
  'Projects that already use it keep their look and logo.': '이미 이 키트를 쓴 편집 작업은 모습과 로고가 그대로 남아요.',
  '{weight} titles': '제목 {weight}', 'unit:colour': '색 {n}개',
  // 만들기 · 고치기
  Colours: '색', Titles: '제목', 'Closing line': '끝맺는 말', 'Other text': '다른 글자', 'Text style': '글자 모양', 'Line up': '정렬',
  'Add a colour': '색 더하기', 'Remove colour {n}': '색 {n} 빼기', 'Current logo': '지금 로고', 'Remove the logo': '로고 빼기',
  'A PNG with a see-through background works best. Up to {mb} MB.': '배경이 투명한 PNG가 가장 잘 어울려요. {mb}MB까지 올릴 수 있어요.',
  'Only fonts that look the same in the preview and the exported file.': '미리보기와 내보낸 파일에서 똑같이 보이는 글꼴만 있어요.',
  'Handle or credit line': '핸들 또는 크레딧 줄', 'Shown small at the end, like @yourname.': '끝에 작게 보여요. 예: @yourname',
  'The last scene of a video that uses this kit.': '이 키트를 쓴 영상의 마지막 장면이에요.',
  'Your work name': '작품 이름', 'your name': '내 이름',
  // 서버가 돌려주는 말
  'That saved kit wasn’t found.': '그 키트를 찾지 못했어요.',
  'Give the kit a name (up to 40 characters).': '키트 이름을 적어 주세요. (40자까지)',
  'Choose one to three colours.': '색을 1~3개 골라 주세요.', 'Choose a font from the list.': '목록에서 글꼴을 골라 주세요.',
  'Choose a weight from the list.': '목록에서 굵기를 골라 주세요.', 'Choose how text lines up.': '글자 정렬을 골라 주세요.',
  'Keep the handle or credit line to 60 characters.': '핸들이나 크레딧 줄은 60자까지 쓸 수 있어요.',
  'Keep the closing line to 80 characters.': '끝맺는 말은 80자까지 쓸 수 있어요.',
  // 새 프로젝트 "Use a saved kit"
  'Use a saved kit': '저장해 둔 키트 쓰기', 'Save a kit': '키트 저장하기', 'Optional. Your logo, colours and closing line, saved to reuse.': '꼭 필요하지는 않아요. 로고, 색, 끝맺는 말을 저장해 둔 것이에요.',
  'Uses its colours, text style, logo and closing line. You can change them in the editor.': '이 키트의 색, 글자 모양, 로고, 끝맺는 말을 써요. 편집기에서 바꿀 수 있어요.',
  // 편집기 · Quick "Use this kit"
  'Use this kit': '이 키트 쓰기', 'Applied {name}': '“{name}” 키트를 적용했어요', 'Apply {name}?': '“{name}” 키트를 적용할까요?',
  'Sets the colours, text style, logo and closing line. You can undo it.': '색, 글자 모양, 로고, 끝맺는 말을 한 번에 바꿔요. 되돌릴 수 있어요.',
  'Uses {name}. Text you changed stays unless you choose otherwise.': '지금 키트: {name}. 직접 고친 글자는 따로 고르지 않으면 그대로 남아요.',
  'You changed 1 thing that this kit also sets.': '이 키트가 바꾸는 것 중 1곳을 직접 고쳤어요.',
  'You changed {n} things that this kit also sets.': '이 키트가 바꾸는 것 중 {n}곳을 직접 고쳤어요.',
  'Only unchanged text': '고치지 않은 글자만', 'Apply to all text': '모든 글자에 적용',
  '“Only unchanged text” keeps your own colours, text and logo. “Apply to all text” uses the kit everywhere.': '‘고치지 않은 글자만’은 직접 고른 색, 글자, 로고를 그대로 둬요. ‘모든 글자에 적용’은 모든 글자에 키트를 써요.',
  'The kit couldn’t be applied. Undo your last change and try again.': '키트를 적용하지 못했어요. 마지막 편집을 되돌린 뒤 다시 시도해 주세요',
};
