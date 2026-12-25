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
