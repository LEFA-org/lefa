// 링크 읽기의 "접속" 부분 — Workers 구현 (wrangler alias로 platform/links-fetch.ts 자리에 들어간다).
// Node는 이름을 풀어 확인한 주소로만 접속한다(DNS 고정). Workers의 fetch는 주소를 못 고르므로 같은 보장을 할 수 없다:
//  · 접속 전에 DNS-over-HTTPS로 A · AAAA를 모두 물어 하나라도 내부망이면 거절하고 (Node와 같은 표 — lib/ip-ranges.ts),
//  · 리다이렉트는 fetch가 따라가지 못하게(redirect: 'manual') 하고 lib/links.ts가 다음 주소마다 다시 확인한다.
//  · Workers 자체가 사설망 · 루프백으로 나갈 수 없어 DNS rebinding의 피해 모양이 다르다 (설계 문서). IP 직접 주소는 바로 같은 표로 검사한다.
import { isIP, isPrivateAddress } from '../lib/ip-ranges';

export { isIP, isPrivateAddress };
export class BlockedLinkError extends Error {}
export const BLOCKED = 'This address is on a private network, so it can’t be added.';

/** 테스트만: 이름 풀기 · fetch 바꿔 끼우기 (loopbackPort는 Node 쪽과 모양을 맞추려는 자리 — Workers에서는 쓰지 않는다) */
export const linkTesting: { loopbackPort: number | null; resolve: ((host: string) => Promise<{ address: string; family: number }[]>) | null; fetch?: typeof fetch } = { loopbackPort: null, resolve: null };

const DOH = () => process.env.LINK_DOH_URL || 'https://cloudflare-dns.com/dns-query';

type DohAnswer = { Status?: number; Answer?: { type: number; data: string }[] };
async function doh(host: string, type: 'A' | 'AAAA', deadline: number): Promise<string[]> {
  const f = linkTesting.fetch ?? fetch;
  const res = await f(`${DOH()}?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(Math.max(1, Math.min(3000, deadline - Date.now()))) });
  if (!res.ok) throw new Error(`DNS lookup answered ${res.status}`);
  const j = (await res.json()) as DohAnswer;
  const want = type === 'A' ? 1 : 28; // CNAME(5)은 따라간 결과가 같이 온다
  return (j.Answer ?? []).filter((a) => a.type === want).map((a) => a.data);
}

async function resolveAll(host: string, deadline: number): Promise<{ address: string; family: number }[]> {
  if (linkTesting.resolve) return linkTesting.resolve(host);
  // 한쪽만 실패해도 막는다: 못 본 주소가 내부망일 수 있다. 둘 다 비면 "찾을 수 없다"
  const [a, aaaa] = await Promise.all([doh(host, 'A', deadline), doh(host, 'AAAA', deadline)]);
  return [...a.map((address) => ({ address, family: 4 })), ...aaaa.map((address) => ({ address, family: 6 }))];
}

export type Hop = { status: number; location: string | null; type: string; body: Buffer };

/** 주소 하나에 한 번 접속한다 (리다이렉트는 따라가지 않는다). 내부망이면 BlockedLinkError */
export async function fetchHop(u: URL, deadline: number, maxBytes: number): Promise<Hop> {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  if (port !== 80 && port !== 443) throw new BlockedLinkError('Only links on the usual web ports (80 and 443) can be read.');
  const addrs = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolveAll(host, deadline).catch(() => []);
  if (!addrs.length) throw new Error('We couldn’t find this site.');
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new BlockedLinkError(BLOCKED);
  const f = linkTesting.fetch ?? fetch;
  const res = await f(u, {
    method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    headers: { 'user-agent': 'LefaLinkPreview/1.0 (reads the page title for links people add)', accept: 'text/html,application/xhtml+xml,application/json;q=0.9', 'accept-encoding': 'identity' },
  }).catch((e: Error) => { throw e.name === 'TimeoutError' || e.name === 'AbortError' ? new Error('The site took too long to answer.') : e; });
  const location = res.headers.get('location');
  if (res.status >= 300 && res.status < 400) { await res.body?.cancel().catch(() => {}); return { status: res.status, location, type: '', body: Buffer.alloc(0) }; }
  const chunks: Uint8Array[] = []; let n = 0;
  const reader = res.body?.getReader();
  try {
    while (reader && n < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const room = maxBytes - n; chunks.push(value.length > room ? value.subarray(0, room) : value); n += value.length;
    }
  } finally { await reader?.cancel().catch(() => {}); }
  return { status: res.status, location, type: res.headers.get('content-type') ?? '', body: Buffer.concat(chunks) };
}
