// Workers 쪽 "요청한 사람의 IP"를 정하는 단 한 곳 (Node 쪽은 apps/web/client-ip.mjs).
//
// Node 쪽 규칙의 Workers 판: Workers에는 소켓도, 앞단 프록시 체인도 없다. 요청은 항상 Cloudflare 엣지를 거치고,
// 엣지는 요청에 적혀 온 cf-connecting-ip를 지우고 실제 접속자의 주소로 다시 쓴다 → 이 값 하나만 믿는다.
// x-forwarded-for · x-real-ip · forwarded · true-client-ip는 요청한 사람이 마음대로 쓸 수 있으니 읽지 않는다
// (Node 쪽이 "루프백일 때 XFF의 마지막 값"으로 물러나는 길은 여기엔 없다 — 물러날 프록시가 없다).
// 로컬 wrangler dev에는 엣지가 없어서 cf-connecting-ip를 workerd가 채운다. 운영에서만 의미 있는 규칙이고, 로컬에서 헤더를 흉내 내는 건 로컬 개발자의 일이다.

const V4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

function isIp(s: string): boolean {
  if (V4.test(s)) return true;
  if (!s.includes(':')) return false;
  if (!/^[0-9a-fA-F:.]+$/.test(s)) return false; // IPv6 글자만 (zone id · 괄호 · 경로 따위를 막는다)
  try { new URL(`http://[${s}]/`); return true; } catch { return false; }
}

export function clientIp(headers: Headers): string {
  const cf = headers.get('cf-connecting-ip')?.trim() ?? '';
  return cf && isIp(cf) ? cf : 'unknown';
}

/** API · SSR 로더로 넘길 헤더: 요청한 사람이 보낸 IP 관련 헤더를 지우고 우리가 정한 값 하나만 둔다 (client-ip.mjs의 withClientIp와 같은 모양) */
export function withClientIp(headers: Headers): Headers {
  const out = new Headers(headers);
  const ip = clientIp(headers);
  for (const h of ['x-forwarded-for', 'x-real-ip', 'forwarded', 'true-client-ip', 'cf-connecting-ip']) out.delete(h);
  out.set('x-forwarded-for', ip);
  return out;
}
