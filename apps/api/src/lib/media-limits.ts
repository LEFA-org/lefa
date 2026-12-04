// Media Lab 한도의 어댑터 (S2) — 한 사람의 한 달 이미지 · 영상 한도와 이번 달 사용량을 여기서만 읽는다.
// 계약: 혜택(entitlements · Founding)은 s2-founding의 lib/entitlements.ts `getLimits(userId, kind)`가 정한다 (kind: media_video_monthly · media_image_monthly).
// 그 브랜치가 들어오기 전까지는 media-config의 무료 기본값을 돌려준다 — 들어오면 아래 `getLimits`만 그쪽을 부르도록 바꾼다.
// 사용량은 media_jobs를 센다(이 파일). 이번 달(UTC) 시작 이후 ready, 그리고 소식이 끊기지 않은 rendering
import { sql } from 'drizzle-orm';
import { MEDIA_CONFIG, type MediaKind } from './media-config';
import { monthStart, nextMonthStart } from './media-layout';
import { db } from './db';

export type MediaLimitKind = 'media_video_monthly' | 'media_image_monthly';
export const limitKindOf = (k: MediaKind): MediaLimitKind => (k === 'video' ? 'media_video_monthly' : 'media_image_monthly');
/** 한도: limit이 null이면 끝이 없다. source: 무료 기본값인지 혜택인지 (화면의 "Founding Creators get more") */
export type MediaLimit = { limit: number | null; source: 'free' | 'benefit' };
export type MediaUsage = MediaLimit & { kind: MediaKind; used: number; resetsAt: string };

/** 무료 계정의 한 달 한도 — 로그인 없는 소개 · 샘플 화면도 여기서 읽는다 ("[N] videos and [N] images a month") */
export const freeLimits = () => ({ videos: MEDIA_CONFIG.free.videosPerMonth, images: MEDIA_CONFIG.free.imagesPerMonth });

/** lib/entitlements.ts의 getLimits 자리 — 지금은 무료 기본값 */
async function getLimits(_userId: string, kind: MediaLimitKind): Promise<MediaLimit> {
  const free = freeLimits();
  return { limit: kind === 'media_video_monthly' ? free.videos : free.images, source: 'free' };
}

type Exec = Pick<typeof db, 'execute'>;
/** 이번 달 사용량을 세는 조건 (lib/media-jobs.ts의 자리 잡기도 같은 조건으로 센다) */
export const countsTowardLimit = (staleMs = MEDIA_CONFIG.staleAfterMs) =>
  sql`(status = 'ready' or (status = 'rendering' and heartbeat_at > now() - make_interval(secs => ${staleMs / 1000})))`;

export async function usedThisMonth(userId: string, kind: MediaKind, x: Exec = db, now = new Date()): Promise<number> {
  const [r] = await x.execute(sql`select count(*)::int as n from media_jobs where user_id = ${userId} and kind = ${kind} and created_at >= ${monthStart(now).toISOString()} and ${countsTowardLimit()}`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

export async function mediaUsage(userId: string, kind: MediaKind, x: Exec = db): Promise<MediaUsage> {
  const [lim, used] = await Promise.all([getLimits(userId, limitKindOf(kind)), usedThisMonth(userId, kind, x)]);
  return { ...lim, kind, used, resetsAt: nextMonthStart().toISOString() };
}
