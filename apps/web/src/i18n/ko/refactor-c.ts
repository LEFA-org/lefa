// 한국어 교정 후속 C: 영어 어순으로 조각을 이어 붙이던 곳을 완성 문장 키로 (스튜디오 · 작품 · 가져오기 · 부품 · 구매 계획 · 알림 · 운영)
import type { Catalog } from '..';

export const refactorC: Catalog = {
  // 스튜디오 › 공개 안 한 변경 버리기
  '{items} will be discarded.': '사라지는 것: {items}.',
  '{items} will be discarded. The photo you removed comes back.': '사라지는 것: {items}. 삭제한 사진은 다시 돌아와요.',
  '{items} will be discarded. The photos you removed come back.': '사라지는 것: {items}. 삭제한 사진들은 다시 돌아와요.',
  'The photo you removed comes back.': '삭제한 사진은 다시 돌아와요.',
  'The photos you removed come back.': '삭제한 사진들은 다시 돌아와요.',
  'The {photos}': '{photos}', 'The new cover': '새 표지', 'The new instructions PDF': '새 설명서 PDF',
  // 스튜디오 › 버전 · 작품
  'Left out because no parts library knows them: {parts}': '어떤 부품 라이브러리에도 없어서 빠진 {parts}',
  '{parts}. This version was converted before Lefa counted bricks without a 3D shape.': '{parts}. 이 버전은 Lefa가 모양 없는 브릭을 세기 전에 변환했어요.',
  'Some bricks couldn’t be matched to parts. This version didn’t count how many.': '일부 브릭을 부품과 맞추지 못했어요. 이 버전은 그 수를 세지 않았어요.',
  'Text|post': '본문',
  // 가져오기
  'unit:added to works': '작품에 추가 {n}개',
  '{posts}, public right away and shown in the work’s Build log tab': '{posts}. 바로 공개되고 작품의 제작 기록 탭에 보여요.',
  '{posts}, shown in the work’s Build log tab': '{posts}. 작품의 제작 기록 탭에 보여요.',
  'Remove group (posts go to Not grouped)|menu': '묶음 풀기',
  // 조립 · 부품 자세히 · 3D 보기 · 게시물
  '<0>Log in</0> to keep your place on every device.': '<0>로그인</0>하면 어느 기기에서든 이어서 조립할 수 있어요.',
  'saved to your account|status': '계정에 저장됨',
  'saved on this device|status': '이 기기에 저장됨',
  'Step {n} <0>of {total}</0>': '{n}단계 <0>(전체 {total}단계)</0>',
  'No photos yet|empty': '아직 사진 없음',
  'Nothing here yet|collection': '담은 작품 없음',
  '{designation} · instance {k} of {n}': '{designation} · 같은 부품 {k}/{n}',
  'Balance (this pose)': '균형 (이 포즈)',
  'v{n} · older version': 'v{n} · 이전 버전',
  'LDraw {id} · BrickLink {bl}': 'LDraw {id} · BrickLink {bl}',
  'LDraw {id} · BrickLink number not in LDraw (probably {bl})': 'LDraw {id} · LDraw에 BrickLink 번호가 없어요 (아마 {bl})',
  '<0>{amount}</0> <1>each</1>': '<1>개당</1> <0>{amount}</0>',
  // 알림
  'Your saved work <0>{title}</0> was updated to v{version}': '저장한 작품 <0>{title}</0>의 v{version} 버전이 나왔어요',
  'Your saved work <0>{title}</0> was updated': '저장한 작품 <0>{title}</0>의 업데이트가 나왔어요',
  // 부품 · 구매 계획
  'All parts · BrickLink XML': '모든 부품 · BrickLink XML',
  'Missing parts · BrickLink XML': '부족한 부품 · BrickLink XML',
  'Price unknown for {pieces}: left out, not counted as 0': '가격을 모르는 {pieces}: 합계에서 뺐어요 (0원으로 치지 않아요)',
  '{kinds} for sale on BrickLink · stock as of {time}': 'BrickLink에서 파는 {kinds} · {time} 기준 재고',
  'Showing {n} of {of} · lines that need a check first': '{n}/{of}개 표시 · 확인할 줄이 먼저',
  '{suggestions} · could save {amount}': '{suggestions} · 약 {amount} 절약 가능',
  'Each {amount} · original {original}': '개당 {amount} · 원래 {original}',
  'Each {amount}': '개당 {amount}',
  '{edits} · Undo all': '{edits} · 모두 되돌리기',
  'unit:line has its own condition.': '{n}줄은 상태를 따로 골랐어요.',
  'Wanted List · {lots}': 'Wanted List · {lots}',
  'unit:kind may be hard to find.': '{n}종은 구하기 어려울 수 있어요.',
  'Based on what BrickLink sellers have listed. Few or none for sale now does not mean the part is discontinued.': 'BrickLink 판매자들이 올려 둔 재고를 바탕으로 한 거예요. 지금 파는 곳이 적거나 없다고 해서 단종됐다는 뜻은 아니에요.',
  // 계정
  'Made just now. The link works until {date}. Request it again any time after a day.': '방금 만들었어요. 링크는 {date}까지 쓸 수 있어요. 하루가 지나면 언제든 다시 요청할 수 있어요.',
  'Made {ago} ago. The link works until {date}. Request it again any time after a day.': '{ago}에 만들었어요. 링크는 {date}까지 쓸 수 있어요. 하루가 지나면 언제든 다시 요청할 수 있어요.',
  'Reason: {reason}. “{message}”': '사유: {reason}. “{message}”',
  // 운영
  'Project|media': '편집 작업',
};
