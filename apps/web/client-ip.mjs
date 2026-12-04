// 요청한 사람의 IP를 정하는 단 한 곳. 웹 서버(server.mjs)만 이 값을 정하고, API는 웹 서버가 넘긴 x-forwarded-for의 첫 값만 믿는다.
//
// 배포 구조: 인터넷 → Cloudflare → (터널 · nginx, 같은 서버의 루프백) → 웹 서버 → API. 원본 서버는 바깥에서 직접 닿지 않는다.
//  · 연결이 루프백이 아니면(= 프록시 없이 직접 닿았으면) 소켓 주소만 믿고, 요청에 적힌 헤더는 모두 무시한다.
//  · 연결이 루프백이면 Cloudflare가 덮어쓰는 cf-connecting-ip를 쓴다. 없으면 x-forwarded-for의 **마지막** 값(= 우리 쪽 프록시가 붙인 값)을 쓴다.
//    첫 값은 요청한 사람이 마음대로 쓸 수 있어서 믿지 않는다 (예전에는 이 값을 믿어 횟수 제한을 피할 수 있었다).
import { isIP } from 'node:net';

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const clean = (v) => { const s = typeof v === 'string' ? v.trim() : ''; return s && isIP(s) ? s : null; };

/** @param {string | null | undefined} socketAddr 연결 상대의 주소  @param {{ get(name: string): string | null }} headers */
export function clientIp(socketAddr, headers) {
  const peer = socketAddr ? socketAddr.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, '') : '';
  if (!LOOPBACK.has(socketAddr ?? '') && !LOOPBACK.has(peer)) return clean(peer) ?? 'unknown';
  const cf = clean(headers.get('cf-connecting-ip'));
  if (cf) return cf;
  const hops = (headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return clean(hops[hops.length - 1]) ?? clean(peer) ?? 'unknown';
}

/** API · SSR 로더로 넘길 헤더: 요청한 사람이 보낸 IP 관련 헤더를 지우고 우리가 정한 값 하나만 둔다 */
export function withClientIp(socketAddr, headers) {
  const out = new Headers(headers);
  const ip = clientIp(socketAddr, headers);
  for (const h of ['x-forwarded-for', 'x-real-ip', 'forwarded', 'true-client-ip', 'cf-connecting-ip']) out.delete(h);
  out.set('x-forwarded-for', ip);
  return out;
}
