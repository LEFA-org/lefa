// 링크 읽기의 "접속" 부분 — Node 구현 (lib/links.ts가 쓴다. Workers는 links-fetch.workers.ts로 바뀐다 — wrangler alias).
// 제목을 읽으러 서버가 남의 주소에 접속하므로 SSRF를 막는다: 이름을 풀어 나온 주소가 하나라도 내부망이면 거절하고, **확인한 주소로만** 접속한다 (DNS rebinding).
// 리다이렉트를 따라가는 반복 · 크기 · 시간 한도 · HTML/JSON 확인은 lib/links.ts가 두 플랫폼 공통으로 한다.
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP as nodeIsIP } from 'node:net';

export const isIP = (s: string): 0 | 4 | 6 => nodeIsIP(s) as 0 | 4 | 6;

export class BlockedLinkError extends Error {}
export const BLOCKED = 'This address is on a private network, so it can’t be added.';

const blocked = new BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) blocked.addSubnet(a, p, 'ipv4');
// IPv6: 미지정 · 루프백 · NAT64 · 6to4 · Teredo · 문서용 · ULA · 링크 로컬 · 멀티캐스트 (v4 매핑은 아래에서 v4로 풀어 본다 —
// BlockList에 ::ffff:0:0/96을 넣으면 모든 IPv4가 걸린다)
for (const [a, p] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]] as const) blocked.addSubnet(a, p, 'ipv6');

/** 내부망 · 특수 용도 주소인지 (IP가 아니면 true — 모르면 막는다) */
export function isPrivateAddress(ip: string): boolean {
  const v = nodeIsIP(ip);
  if (v === 0) return true;
  if (v === 4) return blocked.check(ip, 'ipv4');
  const v4 = mappedV4(ip); // ::ffff:127.0.0.1 · ::ffff:7f00:1 우회
  return v4 ? blocked.check(v4, 'ipv4') : blocked.check(ip, 'ipv6');
}
/** IPv4 매핑 IPv6 (::ffff:a.b.c.d)면 그 IPv4 */
function mappedV4(ip: string): string | null {
  let s = ip.toLowerCase();
  const dotted = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) { const n = dotted[2]!.split('.').map(Number); s = `${dotted[1]}${((n[0]! << 8) | n[1]!).toString(16)}:${((n[2]! << 8) | n[3]!).toString(16)}`; }
  const [head, tail] = s.includes('::') ? s.split('::') as [string, string] : [s, ''];
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const g = [...h, ...Array(8 - h.length - t.length).fill('0'), ...t].map((x) => parseInt(x || '0', 16));
  if (g.length !== 8 || g.slice(0, 5).some((x) => x !== 0) || g[5] !== 0xffff) return null;
  return [g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255].join('.');
}

/** 테스트만: 내 컴퓨터의 테스트 서버(이 포트) · 이름 풀기 바꿔 끼우기 */
export const linkTesting: { loopbackPort: number | null; resolve: ((host: string) => Promise<{ address: string; family: number }[]>) | null } = { loopbackPort: null, resolve: null };

async function resolvePublic(u: URL): Promise<{ address: string; family: 4 | 6 }> {
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  const addrs = nodeIsIP(host) ? [{ address: host, family: nodeIsIP(host) }] : await (linkTesting.resolve ?? ((h: string) => lookup(h, { all: true, verbatim: true })))(host).catch(() => []);
  if (!addrs.length) throw new Error('We couldn’t find this site.');
  const testServer = (a: string) => linkTesting.loopbackPort !== null && port === linkTesting.loopbackPort && (a === '127.0.0.1' || a === '::1');
  // 이름이 여러 주소로 풀리면 전부 공개 주소여야 한다
  if (addrs.some((a) => isPrivateAddress(a.address) && !testServer(a.address))) throw new BlockedLinkError(BLOCKED);
  if (port !== 80 && port !== 443 && !testServer(addrs[0]!.address)) throw new BlockedLinkError('Only links on the usual web ports (80 and 443) can be read.');
  return { address: addrs[0]!.address, family: addrs[0]!.family === 6 ? 6 : 4 };
}

export type Hop = { status: number; location: string | null; type: string; body: Buffer };
function get(u: URL, addr: { address: string; family: 4 | 6 }, deadline: number, maxBytes: number): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: 'GET', agent: false, timeout: Math.max(1, deadline - Date.now()),
      headers: { 'user-agent': 'LefaLinkPreview/1.0 (reads the page title for links people add)', accept: 'text/html,application/xhtml+xml,application/json;q=0.9', 'accept-encoding': 'identity' },
      // 확인한 주소로만 접속한다 (사이에 DNS가 바뀌어도)
      lookup: ((_h: string, o: { all?: boolean }, cb: (e: Error | null, a: unknown, f?: number) => void) => (o?.all ? cb(null, [{ address: addr.address, family: addr.family }]) : cb(null, addr.address, addr.family))) as never,
    }, (res) => {
      const status = res.statusCode ?? 0;
      const location = typeof res.headers.location === 'string' ? res.headers.location : null;
      if (status >= 300 && status < 400) { res.destroy(); resolve({ status, location, type: '', body: Buffer.alloc(0) }); return; }
      const chunks: Buffer[] = []; let n = 0; let done = false;
      const finish = () => { if (done) return; done = true; resolve({ status, location, type: String(res.headers['content-type'] ?? ''), body: Buffer.concat(chunks) }); };
      res.on('data', (c: Buffer) => { if (done) return; const room = maxBytes - n; n += c.length; chunks.push(room < c.length ? c.subarray(0, Math.max(0, room)) : c); if (n >= maxBytes) { finish(); res.destroy(); } });
      res.on('end', finish); res.on('close', finish); res.on('error', (e) => (done ? undefined : reject(e)));
    });
    req.on('timeout', () => req.destroy(new Error('The site took too long to answer.')));
    req.on('error', reject);
    req.end();
  });
}

/** 주소 하나에 한 번 접속한다 (리다이렉트는 따라가지 않는다 — 부르는 쪽이 매번 다시 확인하며 따라간다). 내부망이면 BlockedLinkError */
export async function fetchHop(u: URL, deadline: number, maxBytes: number): Promise<Hop> {
  return get(u, await resolvePublic(u), deadline, maxBytes);
}
