// invites 묶음 (ko) — Studio › Analytics › Invites (S3 · FND-06 · AN07)와 보고서 내보내기 (ANL-08). 창작자는 숫자만 본다
import type { Catalog } from '..';

export const invites: Catalog = {
  // 탭 · 머리
  Invites: '초대', 'Invite links': '초대 링크', 'New invite link': '새 초대 링크',
  'Invite builders you know. When someone signs up through your link, it’s counted here. Invites don’t earn money or points.': '알고 지내는 창작자를 초대해 보세요. 누군가 내 링크로 가입하면 여기에서 숫자로 볼 수 있어요. 초대한다고 돈이나 포인트가 생기지는 않아요.',
  '{n} of {max} links running': '링크 {max}개 중 {n}개를 켜 두었어요',
  'All time · since you made your first invite link on {date}': '전체 기간 · {date}에 첫 초대 링크를 만든 뒤로',
  // 숫자 카드
  'Signed up': '가입한 사람', 'Published a first work': '첫 작품을 공개한 사람',
  'Visitors who opened one of your invite links': '내 초대 링크를 열어 본 방문자 수예요', 'New accounts made through your links': '내 링크로 새로 만들어진 계정 수예요',
  'Of the {n} who signed up': '가입한 {n}명 중', 'Of the people who signed up': '가입한 사람 중', 'fewer than 5': '5 미만',
  'Numbers under 5 show as “<5” and aren’t added to the totals, so no one can be identified.': '5보다 작은 숫자는 “<5”로 표시하고 합계에도 넣지 않아요. 누가 가입했는지 짐작할 수 없게 하기 위해서예요.',
  // 표
  Made: '만든 날', 'First work': '첫 작품',
  'Active|invite': '사용 중', 'Stopped by you': '내가 멈춤', 'Paused by Lefa': 'Lefa가 멈춤', 'Expired|invite': '기간 끝남', 'Full|invite': '가입 마감',
  'Copy {name}': '{name} 링크 복사', Rename: '이름 바꾸기', 'Rename {name}': '{name} 이름 바꾸기', 'Stop link': '링크 멈추기', 'Stop {name}': '{name} 멈추기',
  'Stop “{name}”?': '“{name}” 링크를 멈출까요?', 'People who open it still reach Lefa, but they aren’t counted. You can turn it back on later.': '멈춘 뒤에도 링크를 열면 Lefa로 들어올 수 있지만, 숫자에는 넣지 않아요. 나중에 다시 켤 수 있어요.',
  'Turn back on': '다시 켜기', 'Turn {name} back on': '{name} 다시 켜기', 'Delete {name}': '{name} 지우기',
  'Delete “{name}”?': '“{name}” 링크를 지울까요?', 'The link stops counting sign-ups and its numbers are removed from this page. People who signed up keep their accounts.': '이 링크로 가입해도 더는 세지 않고, 지금까지의 숫자도 이 화면에서 사라져요. 이미 가입한 사람의 계정은 그대로 남아요.',
  'No invite links yet': '아직 초대 링크가 없어요',
  'Make a link, give it a name like “Brick club” or “Instagram bio”, and share it. You’ll see how many people opened it and signed up.': '링크를 만들고 “브릭 동호회”나 “Instagram 프로필”처럼 이름을 붙여 공유해 보세요. 몇 명이 링크를 열고 가입했는지 여기에서 볼 수 있어요.',
  // 한도 · 볼 수 있는 것
  'Limits that keep invites fair': '초대를 공정하게 운영하기 위한 한도', 'Up to {n} links at a time.': '링크는 한 번에 {n}개까지 켜 둘 수 있어요.', 'Stop one to make another.': '하나를 멈추면 새로 만들 수 있어요.',
  'Up to {n} sign-ups per link.': '링크 하나로는 가입을 {n}명까지 세어요.', 'After that the link still opens Lefa but no longer counts.': '그 뒤에도 링크로 Lefa에 들어올 수는 있지만, 더는 세지 않아요.',
  'Links expire after {n} days.': '링크는 만든 지 {n}일이 지나면 끝나요.', 'Only one sign-up a day counts from each browser.': '같은 브라우저에서는 가입을 하루에 한 번만 세어요.',
  'Repeated sign-ups from the same place aren’t counted. If a link gets many of them, Lefa pauses it to check.': '같은 곳에서 여러 번 가입한 것은 세지 않아요. 이런 가입이 많은 링크는 Lefa가 살펴보는 동안 잠시 멈춰 둬요.',
  'What you can see': '내가 볼 수 있는 것', 'Only counts. You don’t see who signed up through your link unless they follow you or make their own profile public.': '숫자만 보여요. 상대가 나를 팔로우하거나 자기 프로필을 공개하지 않으면 누가 내 링크로 가입했는지 알 수 없어요.',
  'A sign-up counts only if it happens in the browser that opened your link, within {n} days.': '내 링크를 연 브라우저에서 {n}일 안에 가입해야 숫자에 들어가요.',
  // 대화상자
  'Rename invite link': '초대 링크 이름 바꾸기', 'Name it after where you’ll share it, so you can tell your links apart. Only you see the name.': '공유할 곳의 이름을 붙이면 링크를 구분하기 쉬워요. 이름은 나만 볼 수 있어요.',
  'Make link': '링크 만들기', 'Brick club Seoul': '서울 브릭 동호회', 'Where the link goes': '링크를 누르면 열리는 페이지',
  // 서버의 알림 · 오류
  'Invite link made': '초대 링크를 만들었어요', 'Name saved': '이름을 저장했어요', 'Link stopped': '링크를 멈췄어요', 'Link turned back on': '링크를 다시 켰어요', 'Link deleted': '링크를 지웠어요',
  'Give the link a name.': '링크 이름을 적어 주세요.', 'Choose one of your public works.': '내 공개 작품 중에서 골라 주세요.', 'That invite link isn’t there any more.': '이 초대 링크를 더는 찾을 수 없어요.',
  'Lefa paused this link because many sign-ups came from the same place. You can delete it and make another.': '같은 곳에서 가입이 여러 번 들어와서 Lefa가 이 링크를 멈췄어요. 지우고 새로 만들 수 있어요.',
  'This link has expired. Make a new one.': '기간이 끝난 링크예요. 새로 만들어 주세요.', 'Couldn’t make a link. Try again.': '링크를 만들지 못했어요. 다시 시도해 주세요.',
  // 보고서 내보내기 (ANL-08)
  'Downloads your invite links as a CSV file. As on this page, numbers under 5 aren’t shown.': '초대 링크 목록을 CSV 파일로 내려받아요. 이 화면과 마찬가지로 5보다 작은 숫자는 빠져 있어요.',
  'Downloads this tab as a CSV file for the period you picked. As on this page, days start at midnight UTC and very small numbers are combined.': '지금 보고 있는 탭을 고른 기간 그대로 CSV 파일로 내려받아요. 이 화면과 마찬가지로 하루는 한국 시간 오전 9시에 시작하고, 아주 작은 숫자는 합쳐서 들어가요.',
  // Settings › Benefits (Ops가 준 초대 링크 한도)
  'How many invite links you can have running at a time (Analytics › Invites).': '한 번에 켜 둘 수 있는 초대 링크 수예요 (분석 › 초대).', 'Up to {n} links at a time · set by Lefa': '한 번에 링크 {n}개까지 · Lefa가 정한 한도',
};
