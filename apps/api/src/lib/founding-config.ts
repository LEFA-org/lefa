// Founding Creators · 무료 한도 · 혜택 · 피드백의 숫자 (S2 · FND-01 ~ 05) — 여기 한 곳에만 둔다. 화면 · 서버 검사는 모두 이 값을 읽는다.
// 아직 정하지 않은 값이다 (TBD — 사람이 정한다: ~/Downloads/LEFA_D2_D3_Review.md "임시값"). 바꾸면 코드 리뷰를 거친다 — 그것이 "관리자만 · 기록" 규칙이다.
// 웹도 이 파일을 읽는다 (공개 페이지 · 설정 화면의 숫자): 서버 전용 import를 하지 않는다
import type { EntitlementKind } from '@lefa/db';

/** 한도가 있는 혜택 (getLimits가 계산한다) */
export type MeteredKind = Exclude<EntitlementKind, 'founding_badge'>;
/** 그중 Media Lab (기간마다 몇 번) — Founding이 주고 Settings › Benefits가 이번 달 쓴 양을 보여 준다. invite_links는 따로 (INVITES) */
export const METERED_KINDS = ['media_video_monthly', 'media_image_monthly'] as const satisfies readonly MeteredKind[];
export type MediaMeteredKind = (typeof METERED_KINDS)[number];

/** 모두가 받는 무료 한도. 혜택이 살아 있으면 그 종류는 혜택의 한도를 쓴다 (더하지 않고 대신한다) */
export const FREE_LIMITS: Record<MeteredKind, { limit: number; period: 'month' }> = {
  media_video_monthly: { limit: 3, period: 'month' }, // TBD: 무료 회전 영상 수 / 달
  media_image_monthly: { limit: 20, period: 'month' }, // TBD: 무료 이미지 수 / 달
  // TBD (S3 · FND-06 자리 값 — 디자인 AN07의 임시값 "5", 사람이 정한다): 한 번에 켜 둘 수 있는 초대 링크 수. 기간과 상관없이 "지금 켜 둔 것"을 센다
  invite_links: { limit: 5, period: 'month' },
};

/** 초대 링크 (S3 · FND-06 · AN07). 모두 TBD — 디자인의 임시값이다 (~/Downloads/LEFA_D2_D3_Review.md "d) 초대 링크 한도"). 한 번에 몇 개는 위 FREE_LIMITS.invite_links */
export const INVITES = {
  /** 링크 하나로 세는 가입 수 — 넘으면 링크는 그대로 열리지만 더 세지 않는다 */
  signupsPerLink: 50, // TBD
  /** 만든 뒤 이 기간이 지나면 끝난다 (열면 보통 방문) */
  expiresDays: 90, // TBD
  /** 같은 브라우저 · 같은 날 되풀이된 가입이 이만큼이면 링크를 멈추고 Lefa가 본다 */
  reviewAfterRepeats: 3, // TBD
  /** 링크를 연 브라우저를 가입까지 기억하는 기간 (초대 쿠키, 일) */
  cookieDays: 7, // TBD
  maxName: 60,
} as const;

/** "곧 끝남"으로 보이는 때 (일): 본인 화면(FND10) · Ops 거르기(OPS-E1) */
export const ENDS_SOON_DAYS = { user: 14, ops: 30 } as const;

/** 로그인하지 않은 사람이 샘플 모델로 해 보는 횟수 (IP마다, 로그인했으면 계정마다 하루 · UTC) — Media Lab이 센다 (media-config가 이 값을 쓴다), Ops에는 보이기만 */
export const SIGNED_OUT_SAMPLE_TRIES_PER_DAY = 3; // TBD

export const FOUNDING = {
  /** 지금 받는 라운드 */
  round: 1,
  /** 라운드마다 승인할 수 있는 자리 수 — 다 차면 승인이 막힌다 (늘리려면 이 값을 바꾼다) */
  spotsPerRound: 50, // TBD
  /** false면 라운드와 상관없이 신청을 받지 않는다 */
  applicationsOpen: true,
  /** 신청에 답하는 기한 (일) — 공개 페이지 · 접수 화면 · Ops 기한 */
  reviewDays: 7, // TBD
  /** 승인 뒤 혜택(Media Lab 한도)이 이어지는 기간 (일) */
  benefitDays: 180, // TBD
  /** 혜택 기간의 Media Lab 한도 (달마다) */
  mediaLimits: { media_video_monthly: 20, media_image_monthly: 100 } as Record<MediaMeteredKind, number>, // TBD
  /** 승인 뒤 이 기간 안에 이만큼 공개한다 (조건 — 지금은 보여 주기만, 지키지 않았다고 자동으로 거두지 않는다) */
  publishWorks: 3, // TBD
  publishWithinDays: 60, // TBD
  /** 배지가 혜택 기간과 함께 끝나는지 (false: 거두기 전까지 남는다) */
  badgeEndsWithBenefits: false, // TBD
  /** 다른 혜택 — 정해지면 이름과 한 줄 설명. null이면 공개 페이지에 "정해지면 여기에 적는다" 칸이 보인다 */
  otherBenefit: null as { title: string; body: string } | null, // TBD
  /** 배지를 거둘 수 있는 조건 (공개 페이지 조건 목록의 마지막 줄) — 정해지면 한 문장. null이면 그 줄이 보이지 않는다 */
  badgeRemovedIf: null as string | null, // TBD
  /** 반려된 사람이 다시 신청할 수 있게 되는 기본 날짜 (일) — 심사자가 바꿀 수 있다 */
  applyAgainDays: 90, // TBD
  /** 신청서 링크 수 */
  maxLinks: 5,
  maxWorks: 6,
  maxMessage: 1000,
} as const;

export const FEEDBACK = {
  /** 한 사람 하루 몇 건 */
  perDay: 5, // TBD
  /** 스크린샷 최대 크기 */
  screenshotMaxBytes: 10 * 1024 * 1024, // TBD (10 MB는 디자인의 임시값)
  minChars: 10,
  maxChars: 2000,
} as const;

/** 신청서의 "무엇을 만드나요?" (FND02) — 고르는 칸 */
export const BUILD_KINDS = ['Creatures', 'Mecha', 'Vehicles', 'Architecture', 'Castle', 'Space', 'Technic', 'Trains', 'Something else'] as const;
