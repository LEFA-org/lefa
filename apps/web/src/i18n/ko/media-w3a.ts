// Media Lab v2 · 브랜드 프리셋 (W3A · ML-105) (ko) — components/media/{BrandPresets,BrandApply}, routes/studio-media-brands, 새 프로젝트 "Use brand", 편집기 · Quick "Apply brand"
import type { Catalog } from '..';

export const mediaW3a: Catalog = {
  // My Media › Brand
  Brand: '브랜드', 'Brand presets': '브랜드 프리셋', 'Brand preset': '브랜드 프리셋', 'Your brand presets': '내 브랜드 프리셋',
  'Brand presets keep your look the same across videos and images.': '브랜드 프리셋으로 여러 영상과 이미지를 같은 모습으로 맞출 수 있어요.',
  'Save your logo, colours and closing line once, then use them in every video.': '로고, 색, 끝맺는 말을 한 번 저장해 두고 모든 영상에 쓰세요.',
  'New brand preset': '새 브랜드 프리셋', 'Edit brand preset': '브랜드 프리셋 고치기', 'Save brand preset': '브랜드 프리셋 저장',
  'Brand preset made': '브랜드 프리셋을 만들었어요', 'Brand preset saved': '브랜드 프리셋을 저장했어요',
  'No brand presets yet': '아직 브랜드 프리셋이 없어요',
  'A brand preset keeps your logo, colours, text style and closing line. Apply it in the editor or when you start a project.': '브랜드 프리셋에는 로고, 색, 글자 모양, 끝맺는 말이 담겨요. 편집기에서나 새 프로젝트를 시작할 때 적용하세요.',
  'You can keep up to {n} brand presets. Delete one to add another.': '브랜드 프리셋은 {n}개까지 둘 수 있어요. 하나를 지우고 더해 주세요.',
  'Delete {name}?': '‘{name}’ 프리셋을 지울까요?', 'Deleted {name}': '‘{name}’ 프리셋을 지웠어요',
  'Projects that already use it keep their look and logo.': '이미 이 프리셋을 쓴 프로젝트는 모습과 로고가 그대로 남아요.',
  '{weight} titles': '제목 {weight}', 'unit:colour': '색 {n}개',
  // 만들기 · 고치기
  Colours: '색', Titles: '제목', 'Closing line': '끝맺는 말', 'Other text': '다른 글자', 'Text style': '글자 모양', 'Line up': '정렬',
  'Add a colour': '색 더하기', 'Remove colour {n}': '색 {n} 빼기', 'Current logo': '지금 로고', 'Remove the logo': '로고 빼기',
  'A PNG with a see-through background works best. Up to {mb} MB.': '배경이 투명한 PNG가 가장 잘 어울려요. {mb}MB까지 올릴 수 있어요.',
  'Only fonts that look the same in the preview and the exported file.': '미리보기와 내보낸 파일에서 똑같이 보이는 글꼴만 있어요.',
  'Handle or credit line': '계정 이름 또는 크레딧 줄', 'Shown small at the end, like @yourname.': '끝에 작게 보여요. 예: @yourname',
  'Shown at the end of the video, like where to get the instructions.': '영상 끝에 보여요. 예: 설명서를 받을 수 있는 곳',
  'The last scene of a video with this brand.': '이 브랜드를 쓴 영상의 마지막 장면이에요.',
  'Your work name': '작품 이름', 'your name': '내 이름',
  // 서버가 돌려주는 말
  'That brand preset wasn’t found.': '그 브랜드 프리셋을 찾지 못했어요.',
  'Give the brand preset a name (up to 40 characters).': '브랜드 프리셋 이름을 적어 주세요. (40자까지)',
  'Choose one to three colours.': '색을 하나에서 세 개까지 골라 주세요.', 'Choose a font from the list.': '목록에서 글꼴을 골라 주세요.',
  'Choose a weight from the list.': '목록에서 굵기를 골라 주세요.', 'Choose how text lines up.': '글자 정렬을 골라 주세요.',
  'Keep the handle or credit line to 60 characters.': '계정 이름이나 크레딧 줄은 60자까지 쓸 수 있어요.',
  'Keep the closing line to 80 characters.': '끝맺는 말은 80자까지 쓸 수 있어요.',
  // 새 프로젝트 "Use brand"
  'Use brand': '브랜드 쓰기', 'Make a brand preset': '브랜드 프리셋 만들기', 'Saved looks you can reuse across videos.': '여러 영상에 다시 쓸 수 있게 저장해 둔 모습이에요.',
  'Uses its colours, text style, logo and closing line. You can change them in the editor.': '이 프리셋의 색, 글자 모양, 로고, 끝맺는 말을 써요. 편집기에서 바꿀 수 있어요.',
  'Uses its colours, text style and closing line. Your logo above is used instead of the brand logo.': '이 프리셋의 색, 글자 모양, 끝맺는 말을 써요. 로고는 브랜드 로고 대신 위에서 고른 로고를 써요.',
  // 편집기 · Quick "Apply brand"
  'Apply brand': '브랜드 적용', 'Applied {name}': '‘{name}’ 브랜드를 적용했어요', 'Apply {name}?': '‘{name}’ 브랜드를 적용할까요?',
  'Sets the colours, text style, logo and closing line. You can undo it.': '색, 글자 모양, 로고, 끝맺는 말을 한 번에 바꿔요. 되돌릴 수 있어요.',
  'Uses {name}. Text you changed stays unless you choose otherwise.': '지금 브랜드: {name}. 직접 고친 글자는 따로 고르지 않으면 그대로 남아요.',
  'You changed 1 thing that this brand also sets.': '이 브랜드가 바꾸는 것 중 1곳을 직접 고쳤어요.',
  'You changed {n} things that this brand also sets.': '이 브랜드가 바꾸는 것 중 {n}곳을 직접 고쳤어요.',
  'Only unchanged text': '고치지 않은 글자만', 'Apply to all text': '모든 글자에 적용',
  '“Only unchanged text” keeps your own colours, text and logo. “Apply to all text” uses the brand everywhere.': '‘고치지 않은 글자만’은 직접 고른 색, 글, 로고를 그대로 둬요. ‘모든 글자에 적용’은 어디에나 브랜드를 써요.',
  'The brand couldn’t be applied. Undo your last change and try again.': '브랜드를 적용하지 못했어요. 마지막 편집을 되돌리고 다시 해 보세요.',
};
