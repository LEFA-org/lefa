# 혜택 · 한도 (entitlements, S2 · FND-04)

무료 한도와 혜택(Founding · 운영자가 준 것)을 서버에서 계산하는 한 곳이다. Media Lab(렌더)이 이 계약대로 부른다 — 이름을 바꾸지 않는다.

코드: `apps/api/src/lib/entitlements.ts`(계산 · 주기 · 거두기), `apps/api/src/lib/founding-config.ts`(**숫자는 여기에만**), `apps/api/src/lib/entitlement-usage.ts`(쓴 양을 세는 함수를 꽂는 곳), 표는 `packages/db`의 `entitlements` (마이그레이션 `0047_founding_entitlements_feedback`).

## 규칙

- **혜택은 무료 한도를 대신한다 (더하지 않는다).** 살아 있는 혜택 = 거두지 않았고(`revoked_at` 없음) · 시작했고(`starts_at <= now`) · 끝나지 않은 것(`ends_at` 없음 또는 `> now`). 같은 종류에 여럿이면 한도가 가장 큰 것.
- **끝났거나 거뒀으면 무료 한도로 돌아간다.** 이미 만든 파일은 그대로 남는다 (지우지 않는다).
- **무료 한도는 `FREE_LIMITS`(founding-config)** — DB에 없다. 바꾸는 것은 코드 리뷰를 거친 변경이다 (= "관리자만 · 기록"). Ops › Entitlements는 보여 주기만 한다.
- **기간:** `month` = UTC 달력 한 달 (매달 1일 00:00 UTC에 다시 찬다), `once` = 혜택의 `starts_at` ~ `ends_at` 동안 한 번 (`ends_at` 필수).
- **세는 것은 부르는 쪽이 한다.** 이 모듈은 "얼마까지"만 안다. 쓴 양은 `UsageCounter`로 받는다.
- **숫자는 아직 정하지 않았다 (TBD).** `founding-config.ts`의 값은 임시다. 화면은 그 값을 그대로 보인다.

## 종류

| kind | 세나 | 무엇 |
| --- | --- | --- |
| `media_video_monthly` | 예 | Media Lab 회전 영상 |
| `media_image_monthly` | 예 | Media Lab 이미지 |
| `invite_links` | 예 — 단, 기간이 아니라 **지금 켜 둔 초대 링크 수**를 센다 (S3 · FND-06, `lib/invites.ts`의 `inviteLimit`). 무료 값 `FREE_LIMITS.invite_links`(TBD 5). Founding이 주지 않고 Settings › Benefits의 "이번 달" 막대에도 없다 — Ops가 주면 "Granted by Lefa"에 "한 번에 n개까지"로 보인다 | Analytics › Invites의 초대 링크 |
| `founding_badge` | 아니오 (`limit` · `period` 없음) | Founding Creator 배지 — 살아 있으면 프로필 머리 · 작품 페이지 · 작품 카드에 보인다 (`lib/founding-badge.ts`) |

새 종류는 `packages/db`의 `ENTITLEMENT_KINDS`와 마이그레이션(검사 제약 교체), `founding-config`의 `FREE_LIMITS`(한도가 있는 종류 = 여기 있는 것)가 함께 바뀐다. `METERED_KINDS`는 그중 Media Lab 둘(Founding이 주고 Benefits가 이번 달 쓴 양을 보이는 것)만이다.

`source`: `founding`(신청 승인으로 받은 것) · `grant`(Ops에서 손으로 준 것) · `free`(예약 — 지금은 무료 한도를 표에 적지 않는다).

## 계약 (Media Lab이 쓰는 것)

```ts
import { getLimits, assertWithinLimit, type EntitlementKind, type MeteredKind, type UsageCounter } from '@api/lib/entitlements';

type UsageWindow = { start: Date; end: Date };
type UsageCounter = (userId: string, kind: MeteredKind, window: UsageWindow) => Promise<number>; // window 안에 시작한 렌더 수

getLimits(userId, kind: MeteredKind, opts?: { countUsed?: UsageCounter; now?: Date }): Promise<Limits>
// Limits = { kind, limit, used? (countUsed를 넘겼을 때만), period: 'month' | 'once', source: 'free' | 'founding' | 'grant',
//            endsAt: Date | null, window: UsageWindow, resetsAt: Date | null (month만), entitlementId: string | null }

assertWithinLimit(userId, kind: MeteredKind, countUsed: UsageCounter, opts?: { tx?; need?: number; now?: Date })
// → { ok: true; limits: Limits & { used } } | { ok: false; code: 'limit_reached'; error: string; limits: Limits & { used } }
```

- **렌더를 시작하는 서버 코드에서** 부른다 — 브라우저의 숫자는 믿지 않는다.
- 작업 행을 넣는 **같은 트랜잭션**을 `tx`로 넘긴다. 그러면 계정 · 종류마다 잠금(`pg_advisory_xact_lock`)을 잡고 세므로, 동시에 온 두 시작이 둘 다 마지막 한 자리를 쓰지 못한다 (테스트: 6개를 동시에 시작해 한도 2만 통과).
- `need`는 이번에 쓸 수 (기본 1, 1보다 작으면 1).
- 세지 않는 종류(`founding_badge`) · 모르는 종류로 `getLimits`를 부르면 던진다.
- Settings › Benefits의 "이번 달 n / N"은 `entitlement-usage.ts`의 `USAGE_COUNTERS`로 센다 — 두 Media Lab 종류에 `lib/media-limits.ts`의 `countMediaJobs()`가 꽂혀 있다 (그 기간에 시작해 ready이거나 아직 소식이 끊기지 않은 작업).
- Media Lab은 작업을 시작할 때 `lib/media-limits.ts`의 `mediaUsage`로 `getLimits(userId, kind, { countUsed: countMediaJobs(tx), tx })`를 부른다. `assertWithinLimit` 대신 계정마다 하나의 잠금(`media:<userId>`, 종류와 "한 번에 하나"를 함께 지킨다)을 잡은 같은 트랜잭션에서 세고 작업 행을 넣는다 — 동시에 눌러도 마지막 한 자리는 하나만 쓴다 (테스트: `media-lab.int.test.ts`).
- 무료 한도와 로그인 없는 샘플 횟수(`SIGNED_OUT_SAMPLE_TRIES_PER_DAY`, IP마다 · 로그인했으면 계정마다 하루)는 `founding-config.ts`에만 있다. `media-config.ts`의 `free` · `sample.triesPerDay`는 이 값을 가리킨다.

- **Media Lab이 꺼져 있을 때(`MEDIA_LAB=0`, 루트 로더 `mediaLab`):** 한도(무료 영상 · 이미지, Founding의 더 많은 한도)를 내세우는 줄은 모두 "Coming soon" 표시가 붙는다 — Settings › Benefits(이번 달 막대는 숨김) · /founding-creators · 신청 승인 화면 · /for-creators. Studio 사이드바의 Media 메뉴와 같은 스위치다. 새 자리에 Media 한도 숫자를 쓰면 이 표시(`SoonTag`, `benefitLines(t, mediaLab)`)를 같이 단다. Ops 화면은 운영자가 실제 값을 봐야 하므로 그대로.

## 주고 거두기 (Ops)

- 신청 승인 (`lib/founding.ts` → `grantFounding`): 배지(끝 없음, 설정 `badgeEndsWithBenefits`가 true면 혜택과 함께 끝남) + Media Lab 두 종류(`FOUNDING.mediaLimits`, `FOUNDING.benefitDays` 동안). 같은 트랜잭션에서 신청 상태 · 알림 · 감사 로그.
- 손으로 주기 (`grantEntitlement`, Ops › Entitlements › Grant a benefit): 계정 · 종류 · 한도 · 달마다/한 번 · 시작 · 끝 · **사유(필수)**. 감사 로그 `entitlement.grant`, 알리기를 고르면 `founding` 알림(`granted`).
- 거두기 (`revokeEntitlement`): 사유 코드(필수) · 주인에게 보일 말. Founding에서 온 것이면 "다른 Founding 혜택도"로 함께 거둔다. 감사 로그 `entitlement.revoke`, 알림(`revoked`). 신청 결정 자체는 기록에 그대로 남는다.
- 모두 staff만 (`requireStaff` — 아니면 404).
