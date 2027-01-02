// 화면 주소만 보고 정하는 이동 (계약 §1 · §1.3). 권한 판단이 아니라 목적지다 — 권한은 lib/gate가 loader · rpc · 라우트 이름으로 한다.
// API 게이트(/api/load)와 웹의 화면 라우트 가드(loader 없는 화면)가 같이 쓰게 서버 전용 import가 없다
import type { Access } from './cbt-access';
import type { Phase, Site } from './service-phase';

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
const LEGAL = ['/privacy', '/terms', '/copyright', '/licenses'];
/** 작업 화면 — CBT의 main에서는 beta의 같은 경로로 */
const WORK = ['/studio', '/library', '/settings', '/notifications', '/feedback', '/orders', '/checkout', '/get-parts', '/connect', '/welcome', '/collections', '/ops', '/login', '/signup', '/reset', '/verify-email', '/access'];
const isWork = (p: string) => WORK.some((b) => under(p, b)) || /^\/projects\/[^/]+\/build(\/|$)/.test(p);
/** CBT의 main에서 누구에게나 열리는 화면: 랜딩 · 대기 신청 · CBT 참여 신청(/apply · /apply/status) · 승인된 작품 · 전시관 · 짧은 주소 · 법적 안내 */
const onMain = (p: string) => p === '/' || LEGAL.includes(p) || /^\/(waitlist(\/(cancel|confirm))?|apply(\/status)?|projects\/[^/]+|u\/[^/]+|(@|%40)[^/]+|r\/[^/]+)$/.test(p);
/** CBT의 beta에서 로그인 없이 열리는 화면 */
const onBetaAnon = (p: string) => p === '/signup' || p === '/account-deleted' || LEGAL.includes(p) || ['/login', '/reset', '/verify-email'].some((b) => under(p, b));
/** 참여 권한이 없는 계정이 더 열 수 있는 화면 */
const onBetaAccount = (p: string) => under(p, '/access') || under(p, '/settings');

const originOf = (v: string) => { try { return new URL(v).origin; } catch { return ''; } };

export type MoveInput = { phase: Phase; site: Site; access: Access; path: string; search?: string; appUrl: string; betaUrl: string };

/**
 * 이 화면을 열면 어디로 보내는가 (null = 그대로). 언제나 임시 이동이다.
 * 반복하지 않는 까닭: CBT는 main → beta만, OBT · RELEASE는 beta → main만, 닫힘은 도메인을 옮기지 않는다
 */
export function screenMove({ phase, site, access, path, search = '', appUrl, betaUrl }: MoveInput): string | null {
  const p = path.replace(/(?<=.)\/+$/, '');
  if (phase === 'CLOSED') return null;
  if (phase !== 'CBT') {
    const main = originOf(appUrl), beta = originOf(betaUrl);
    return site === 'beta' && main && beta && main !== beta ? `${main}${path}${search}` : null;
  }
  if (site === 'main') return isWork(p) ? `${originOf(betaUrl)}${path}${search}` : onMain(p) ? null : '/';
  if (access === 'anon') return onBetaAnon(p) ? null : `/login?next=${encodeURIComponent(path + search)}`;
  if (access === 'none' || access === 'verify_email') return onBetaAnon(p) || onBetaAccount(p) ? null : '/access';
  return null;
}
