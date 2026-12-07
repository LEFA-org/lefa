// 분석 이벤트에 쓰는 순수 함수 (DB 없음): 봇 판별 · 일 단위 익명 키 · 유입처 정리 · 소량 집계 보호. 정책은 docs/analytics-events.md
// stats.ts(page_views)와 같은 봇 정규식 · 소금을 쓴다 — 두 곳이 어긋나 같은 방문을 다르게 세는 일이 없게 여기 한 곳에 둔다
import { createHash } from 'node:crypto';
import type { AnalyticsClient } from '@lefa/db';
import { cleanCountry } from './countries';

/** 사람이 아닌 방문: 봇 · 크롤러 · 링크 미리보기 · 헤드리스 브라우저 */
export const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;
/** 브라우저 정보가 없거나 봇이면 true. 서버 안에서 만든 이벤트처럼 정보가 없는 게 정상이면 allowMissing */
export const isBot = (ua: string | null | undefined, allowMissing = false): boolean => (ua ? BOT.test(ua) : !allowMissing);

export const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);
const salt = (d: string) => createHash('sha256').update(`${process.env.STATS_SALT ?? 'lefa-stats'}:${d}`).digest('hex');
/** 그날만 유효한 익명 키 — 날마다 소금이 바뀌어 다른 날과 이어지지 않고, 해시 밖으로 IP · 브라우저 정보는 나가지 않는다 */
export const visitorHash = (day: string, who: string) => createHash('sha256').update(`${salt(day)}|${who}`).digest('base64url').slice(0, 22);
/** 누구인가: 로그인했으면 사용자 id, 아니면 IP · 브라우저 (해시에만 쓰이고 저장하지 않는다) */
export const visitorWho = (viewerId: string | null, ip: string | null, ua: string) => (viewerId ? `u:${viewerId}` : `a:${ip || 'local'}|${ua}`);

// ── 유입처 ──
const MAX_LABEL = 64, MAX_HOST = 100;
/** utm_* 값: 소문자, 공백은 -, 글자 · 숫자 · . _ - 만, 64자까지. 비면 null */
export function cleanLabel(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '').slice(0, MAX_LABEL);
  return s || null;
}
/** 주소(또는 호스트)에서 호스트만: 소문자, www. · 포트 · 경로 · 검색어 · 계정 정보 모두 버린다. 읽을 수 없으면 null */
export function hostOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 2048) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const h = u.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    return /^[a-z0-9.-]+$/.test(h) && (h.includes('.') || h === 'localhost') ? h.slice(0, MAX_HOST) : null; // IPv6 · 점 없는 이름은 유입처로 쓰지 않는다
  } catch { return null; }
}
export type Attribution = { source: string | null; medium: string | null; campaign: string | null };
/** 우리 사이트(APP_URL의 호스트와 그 하위) 안에서 옮겨 온 방문의 유입처 (S3 · Analytics의 "From Lefa") — Direct와 섞지 않는다 */
export const FROM_LEFA = 'lefa';
/**
 * 유입처: utm_source가 있으면 그것, 없으면 referrer 호스트. 아무것도 없으면 'direct'(주소 입력 · 북마크 · 출처를 지우는 앱), 우리 사이트에서 온 것이면 'lefa'.
 * referrer가 있는데 읽을 수 없으면 source = null — "direct"와 섞지 않고 미확인으로 따로 센다
 */
export function attribution(a: { referrer?: unknown; utmSource?: unknown; utmMedium?: unknown; utmCampaign?: unknown }, ownHosts: readonly string[] = []): Attribution {
  const medium = cleanLabel(a.utmMedium), campaign = cleanLabel(a.utmCampaign);
  const utm = cleanLabel(a.utmSource);
  if (utm) return { source: utm, medium, campaign };
  const raw = typeof a.referrer === 'string' ? a.referrer.trim() : '';
  if (!raw) return { source: 'direct', medium, campaign };
  const host = hostOf(raw);
  if (!host) return { source: null, medium, campaign };
  const own = ownHosts.some((o) => host === o || host.endsWith(`.${o}`));
  return { source: own ? FROM_LEFA : host, medium, campaign };
}
/** CF-IPCountry 같은 헤더 값 → ISO-2. 모르는 값(XX · T1 · 빈 값)은 null */
export const countryOf = (v: string | null | undefined): string | null => cleanCountry(v?.trim());

// ── 기기 · 브라우저 묶음 (0059 · N-13) ──
/**
 * 브라우저 정보 → 거친 묶음 하나 (기기 3 × 브라우저 6 = 18가지, ANALYTICS_CLIENTS). 버전 · 운영체제 · 화면 크기는 보지 않는다 — 사람을 가려내는 데 쓸 수 없을 만큼 거칠게.
 * 렌더 · 미리보기 이벤트에만 남는다 (어떤 브라우저에서 내보내기가 실패하는지). 원문은 저장하지 않는다. iPad의 데스크톱 모드는 Mac Safari와 같아 desktop으로 묶인다
 */
export function clientClass(ua: string | null | undefined): AnalyticsClient | null {
  if (!ua) return null;
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? 'tablet' : /Mobi|iPhone|iPod|Android/i.test(ua) ? 'phone' : 'desktop';
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'edge' : /SamsungBrowser\//.test(ua) ? 'samsung' : /Firefox\/|FxiOS\//.test(ua) ? 'firefox'
    : /Chrome\/|CriOS\/|Chromium\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
  return `${device}-${browser}`;
}

// ── 소량 집계 보호 ──
/**
 * 나라별 같은 통계에서 사람 수가 k명 미만인 줄은 보여 주지 않는다 (몇 명뿐인 나라가 누구인지 드러나지 않게).
 * 가려진 줄들은 합쳐서 other로 돌려주되, 합쳐도 k 미만이면 null — 합계에서 빼 보면 한 줄을 알아낼 수 있어서 숫자를 주지 않는다
 */
export function suppressSmall<T extends { n: number }>(rows: readonly T[], k = 5): { shown: T[]; other: number | null; suppressed: number } {
  const shown = rows.filter((r) => r.n >= k);
  const small = rows.filter((r) => r.n < k);
  const sum = small.reduce((s, r) => s + r.n, 0);
  return { shown, other: sum >= k ? sum : null, suppressed: small.length };
}
