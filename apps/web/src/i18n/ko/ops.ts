// ops 묶음 (ko) — Ops › Funnel (GLB-10). 다른 Ops 화면(탭 이름 포함)은 아직 영어만
import type { Catalog } from '..';

export const ops: Catalog = {
  Funnel: '퍼널', 'Funnel steps': '퍼널 단계', 'By source': '유입 경로별', 'Source|funnel': '유입 경로',
  'Landing, sign-up, first work and shares for the whole site. Staff only — creators never see these numbers.': '사이트 전체의 랜딩 · 가입 · 첫 작품 · 공유. 스태프만 볼 수 있어요 — 창작자에게는 이 숫자가 보이지 않아요.',
  'Counts per day, not a path of one person.': '하루 단위로 센 수이지, 한 사람의 경로가 아니에요.',
  'A landing view has only an anonymous key that changes every day and no link to an account, so each step is counted on its own in this period. A step can be bigger than the one before it.': '랜딩 방문에는 날마다 바뀌는 익명 키만 있고 계정과 이어지지 않아서, 단계마다 이 기간 안에서 따로 세요. 그래서 앞 단계보다 큰 단계가 있을 수 있어요.',
  'Nothing was counted in these two periods yet.': '두 기간 모두 아직 센 것이 없어요.',
  'Landing views': '랜딩 방문', 'Sign-ups': '가입', 'First work published': '첫 작품 공개', 'Work shared': '작품 공유',
  '{pct} of landing views': '랜딩 방문의 {pct}', '{pct} of sign-ups': '가입의 {pct}', '{pct} of first works': '첫 작품의 {pct}', 'was {pct}': '이전 {pct}',
  'Visitors who opened the landing page, once per browser per day. Signed-in people and bots aren’t counted.': '랜딩 페이지를 연 방문자, 브라우저마다 하루 한 번. 로그인한 사람과 봇은 세지 않아요.',
  'New accounts made with email or Google.': '메일이나 Google로 새로 만든 계정.',
  'Accounts that published their first work in this period, with no earlier publish on record.': '이 기간에 첫 작품을 공개한 계정 — 그 전에 공개한 기록이 없어요.',
  'Accounts whose work someone else shared from its page (copy link, share card or the device’s share). Owners’ own clicks don’t count.': '다른 사람이 작품 페이지에서 공유한(링크 복사 · 공유 카드 · 기기의 공유) 작품의 주인 계정. 주인이 직접 누른 것은 세지 않아요.',
  'How these are counted': '이 숫자를 세는 방법',
  'Lefa counts this itself, with no third-party trackers. IP addresses aren’t stored, and there are no rows about single people here — only totals. Days are in UTC; the comparison is the {n} days just before.': 'Lefa가 직접 세고 제3자 추적 도구는 쓰지 않아요. IP 주소는 저장하지 않고, 여기에는 한 사람에 대한 줄 없이 합계만 있어요. 날짜는 UTC 기준이고, 비교는 바로 앞 {n}일이에요.',
  'Sign-ups, first works and shares are accounts, each counted once per period. A first work is the first publish Lefa has on record: publishing before event counting started isn’t known, so an older creator’s first publish since then counts as their first.': '가입 · 첫 작품 · 공유는 계정 수이고, 기간마다 한 번씩만 세요. 첫 작품은 Lefa에 기록된 첫 공개예요. 이벤트를 세기 전에 공개한 것은 알 수 없어서, 오래된 창작자는 그 뒤의 첫 공개가 첫 작품으로 세어져요.',
  'Deleted accounts leave these counts, so past periods can go down a little.': '탈퇴한 계정은 숫자에서 빠지므로, 지난 기간의 수가 조금 줄어들 수 있어요.',
  'Only landing views and sign-ups carry a source. Google sign-ups and sign-ups without a tagged link count as Direct. Sites with fewer than 5 of both are grouped.': '유입 경로는 랜딩 방문과 가입에만 있어요. Google 가입과 태그된 링크 없이 한 가입은 직접으로 세요. 둘 다 5 미만인 사이트는 묶어요.',
  'Sign-ups per landing view': '랜딩 방문당 가입',
  'No landing views or sign-ups in these two periods.': '두 기간 모두 랜딩 방문이나 가입이 없어요.',
};
