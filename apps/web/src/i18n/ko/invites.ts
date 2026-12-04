// invites 묶음 (ko) — Studio › Analytics › Invites (S3 · FND-06 · AN07)와 보고서 내보내기 (ANL-08). 창작자는 숫자만 본다
import type { Catalog } from '..';

export const invites: Catalog = {
  // 탭 · 머리
  Invites: '초대', 'Invite links': '초대 링크', 'New invite link': '새 초대 링크',
  'Invite builders you know. When someone signs up through your link, it’s counted here. Invites don’t earn money or points.': '아는 창작자를 초대해 보세요. 누군가 내 링크로 가입하면 여기에 세어져요. 초대로 돈이나 포인트를 받지는 않아요.',
  '{n} of {max} links running': '켜 둔 링크 {n} / {max}개',
  'All time · since you made your first invite link on {date}': '전체 기간 · {date}에 첫 초대 링크를 만든 뒤부터',
  // 숫자 카드
  'Signed up': '가입', 'Published a first work': '첫 작품 공개',
  'Visitors who opened one of your invite links': '내 초대 링크를 연 방문자', 'New accounts made through your links': '내 링크로 만든 새 계정',
  'Of the {n} who signed up': '가입한 {n}명 중', 'Of the people who signed up': '가입한 사람 중', 'fewer than 5': '5 미만',
  'Links with fewer than 5 show “<5” and aren’t added to the totals, so nobody can be picked out.': '5 미만인 링크는 “<5”로 보이고 합계에도 더하지 않아요. 누구인지 알아볼 수 없게요.',
  // 표
  Made: '만든 날', 'First work': '첫 작품',
  'Active|invite': '켜짐', 'Stopped by you': '내가 멈춤', 'Paused by Lefa': 'Lefa가 멈춤', 'Expired|invite': '끝남', 'Full|invite': '가입 수 다 참',
  'Copy {name}': '{name} 복사', Rename: '이름 바꾸기', 'Rename {name}': '{name} 이름 바꾸기', 'Stop link': '링크 멈추기', 'Stop {name}': '{name} 멈추기',
  'Stop “{name}”?': '“{name}”을(를) 멈출까요?', 'People who open it go to Lefa as a normal visit and aren’t counted. You can turn it back on later.': '이 링크를 연 사람은 보통 방문으로 Lefa에 들어오고 세지 않아요. 나중에 다시 켤 수 있어요.',
  'Turn back on': '다시 켜기', 'Turn {name} back on': '{name} 다시 켜기', 'Delete {name}': '{name} 지우기',
  'Delete “{name}”?': '“{name}”을(를) 지울까요?', 'The link stops being an invite and its numbers leave this page. People who signed up keep their accounts.': '링크는 더 이상 초대로 쓰이지 않고 숫자도 이 화면에서 사라져요. 가입한 사람의 계정은 그대로예요.',
  'No invite links yet': '아직 초대 링크가 없어요',
  'Make a link, give it a name like “Brick club” or “Instagram bio”, and share it. You’ll see how many people opened it and signed up.': '링크를 만들고 “브릭 동호회”나 “인스타그램 소개”처럼 이름을 붙여 공유해 보세요. 몇 명이 열고 가입했는지 보여요.',
  // 한도 · 볼 수 있는 것
  'Limits that keep invites fair': '초대를 공정하게 지키는 한도', 'Up to {n} links at a time.': '한 번에 링크 {n}개까지.', 'Stop one to make another.': '하나를 멈추면 새로 만들 수 있어요.',
  'Up to {n} sign-ups per link.': '링크 하나에 가입 {n}명까지.', 'After that the link still opens Lefa but no longer counts.': '그 뒤에도 링크는 Lefa를 열지만 더 세지 않아요.',
  'Links expire after {n} days.': '링크는 {n}일 뒤에 끝나요.', 'One sign-up per browser per day.': '브라우저 하나에 하루 가입 하나.',
  'Repeated sign-ups from the same place aren’t counted, and a link with many of them is paused for review.': '같은 곳에서 되풀이된 가입은 세지 않고, 그런 가입이 많은 링크는 확인을 위해 멈춰요.',
  'What you can see': '볼 수 있는 것', 'Only counts. You don’t see who signed up through your link unless they follow you or make their own profile public.': '숫자만 보여요. 상대가 나를 팔로우하거나 자기 프로필을 공개하지 않으면 누가 내 링크로 가입했는지 알 수 없어요.',
  'An invite counts a sign-up only from a browser that opened your link, for up to {n} days.': '초대는 내 링크를 연 브라우저에서 {n}일 안에 한 가입만 세요.',
  // 대화상자
  'Rename invite link': '초대 링크 이름 바꾸기', 'Name it after where you’ll share it, so you can tell your links apart. Only you see the name.': '공유할 곳의 이름을 붙이면 링크를 구분하기 쉬워요. 이름은 나만 봐요.',
  'Make link': '링크 만들기', 'Brick club Seoul': '서울 브릭 동호회', Opens: '여는 곳',
  // 서버의 알림 · 오류
  'Invite link made': '초대 링크를 만들었어요', 'Name saved': '이름을 저장했어요', 'Link stopped': '링크를 멈췄어요', 'Link turned back on': '링크를 다시 켰어요', 'Link deleted': '링크를 지웠어요',
  'Give the link a name.': '링크 이름을 적어 주세요.', 'Choose one of your public works.': '내 공개 작품 중에서 골라 주세요.', 'That invite link isn’t there any more.': '그 초대 링크는 더 이상 없어요.',
  'Lefa paused this link to check repeated sign-ups. You can delete it and make another.': '되풀이된 가입을 확인하려고 Lefa가 이 링크를 멈췄어요. 지우고 새로 만들 수 있어요.',
  'This link has expired. Make a new one.': '기간이 끝난 링크예요. 새로 만들어 주세요.', 'Couldn’t make a link. Try again.': '링크를 만들지 못했어요. 다시 시도해 주세요.',
  // 보고서 내보내기 (ANL-08)
  'A CSV of your invite links. Counts under 5 stay hidden, as on this page.': '초대 링크의 CSV예요. 5 미만인 숫자는 이 화면처럼 빠져요.',
  'A CSV of this tab for the period you picked, days in UTC. Small numbers stay grouped, as on this page.': '고른 기간의 이 탭 CSV예요. 날짜는 UTC 기준이고, 작은 숫자는 이 화면처럼 묶여요.',
  // Settings › Benefits (Ops가 준 초대 링크 한도)
  'How many invite links you can have running at a time (Analytics › Invites).': '한 번에 켜 둘 수 있는 초대 링크 수예요 (분석 › 초대).', 'Up to {n} links at a time · from Lefa': '한 번에 링크 {n}개까지 · Lefa가 줌',
};
