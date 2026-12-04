// Media Lab 한도의 어댑터 (S2) — 한 사람의 이미지 · 영상 한도와 사용량을 여기서만 읽는다.
// 한도는 lib/entitlements.ts `getLimits(userId, kind)`가 정한다 (kind: media_video_monthly · media_image_monthly): 살아 있는 혜택(Founding · Ops가 준 것)이
// 무료 한도를 대신하고, 없으면 founding-config의 FREE_LIMITS. 혜택이 once(시작 ~ 끝 한 번)면 그 기간을, 아니면 이번 달(UTC)을 센다.
// 사용량은 media_jobs를 센다(이 파일). 그 기간에 시작한 ready, 그리고 소식이 끊기지 않은 rendering
import { sql } from 'drizzle-orm';
import { getLimits, type UsageCounter } from './entitlements';
import { FREE_LIMITS, type MeteredKind } from './founding-config';
import { MEDIA_CONFIG, type MediaKind } from './media-config';
import { monthStart } from './media-layout';
import { db } from './db';

export type MediaLimitKind = Extract<MeteredKind, 'media_video_monthly' | 'media_image_monthly'>;
export const limitKindOf = (k: MediaKind): MediaLimitKind => (k === 'video' ? 'media_video_monthly' : 'media_image_monthly');
const mediaKindOf = (k: MeteredKind): MediaKind => (k === 'media_video_monthly' ? 'video' : 'image');
/** 한도: limit이 null이면 끝이 없다. source: 무료 기본값인지 혜택인지 (화면의 "Founding Creators get more") */
export type MediaLimit = { limit: number | null; source: 'free' | 'benefit' };
export type MediaUsage = MediaLimit & { kind: MediaKind; used: number; resetsAt: string };

/** 무료 계정의 한 달 한도 — 로그인 없는 소개 · 샘플 화면도 여기서 읽는다 ("[N] videos and [N] images a month") */
export const freeLimits = () => ({ videos: FREE_LIMITS.media_video_monthly.limit, images: FREE_LIMITS.media_image_monthly.limit });

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;
/** 이번 달 사용량을 세는 조건 (lib/media-jobs.ts의 자리 잡기도 같은 조건으로 센다) */
export const countsTowardLimit = (staleMs = MEDIA_CONFIG.staleAfterMs) =>
  sql`(status = 'ready' or (status = 'rendering' and heartbeat_at > now() - make_interval(secs => ${staleMs / 1000})))`;

/** 혜택 기간(window) 안에 시작해서 한도에 세는 작업 수 — entitlements의 UsageCounter (Settings › Benefits도 이것을 쓴다) */
export const countMediaJobs = (x: Exec = db): UsageCounter => async (userId, kind, w) => {
  const [r] = await x.execute(sql`select count(*)::int as n from media_jobs where user_id = ${userId} and kind = ${mediaKindOf(kind)}
    and created_at >= ${w.start.toISOString()} and created_at < ${w.end.toISOString()} and ${countsTowardLimit()}`) as unknown as { n: number }[];
  return r?.n ?? 0;
};

export async function usedThisMonth(userId: string, kind: MediaKind, x: Exec = db, now = new Date()): Promise<number> {
  const [r] = await x.execute(sql`select count(*)::int as n from media_jobs where user_id = ${userId} and kind = ${kind} and created_at >= ${monthStart(now).toISOString()} and ${countsTowardLimit()}`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

export async function mediaUsage(userId: string, kind: MediaKind, x: Exec = db): Promise<MediaUsage> {
  const l = await getLimits(userId, limitKindOf(kind), { countUsed: countMediaJobs(x), tx: x });
  // once 혜택은 다시 차지 않는다 — 화면의 "resets on"은 그 혜택이 끝나는 날
  return { limit: l.limit, source: l.source === 'free' ? 'free' : 'benefit', kind, used: l.used ?? 0, resetsAt: (l.resetsAt ?? l.window.end).toISOString() };
}
