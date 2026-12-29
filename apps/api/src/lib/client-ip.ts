// 요청한 사람의 IP를 정하는 단 한 곳 (IP별 횟수 제한 · 방문자 해시 · 이벤트 맥락이 쓴다).
//  · Node: 웹 서버(server.mjs · client-ip.mjs)가 정해 붙인 x-forwarded-for의 첫 값. API는 웹 서버 뒤에만 둔다.
//  · Workers: Cloudflare가 붙이는 cf-connecting-ip만 믿는다. x-forwarded-for는 클라이언트가 마음대로 보낼 수 있고, Workers에는 소켓 주소가 없다.
import { isWorkers } from './runtime';

const clean = (s: string | null | undefined) => { const v = s?.trim(); return v && v.length <= 64 && /^[0-9a-fA-F.:]+$/.test(v) ? v : null; };

export function clientIpOf(h: Headers | null | undefined): string | null {
  if (!h) return null;
  if (isWorkers()) return clean(h.get('cf-connecting-ip'));
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || null;
}

/**
 * 횟수를 세는 단위: IPv4는 주소 하나, IPv6는 앞 64비트(/64 — 한 회선이 통째로 받는 범위라 그 안에서는 주소를 마음대로 바꿀 수 있다).
 * IPv4를 IPv6 모양으로 적은 것(::ffff:a.b.c.d)은 그 IPv4로 센다. IP가 아닌 값('local' 등)은 그대로
 */
export function ipBucket(ip: string): string {
  if (!ip.includes(':')) return ip;
  let host: string;
  try { host = new URL(`http://[${ip}]/`).hostname.slice(1, -1); } catch { return ip; } // 줄여 쓴 표준 모양(소문자 16진수)
  const [head = '', tail] = host.split('::');
  const a = head ? head.split(':') : []; const b = tail ? tail.split(':') : [];
  const g = tail === undefined ? a : [...a, ...Array<string>(8 - a.length - b.length).fill('0'), ...b];
  if (g.slice(0, 5).every((x) => x === '0') && g[5] === 'ffff') return g.slice(6).flatMap((x) => { const n = parseInt(x, 16); return [n >> 8, n & 255]; }).join('.');
  return `${g.slice(0, 4).join(':')}::/64`;
}
