// IP 주소를 읽고 내부망 · 특수 용도 주소인지 가린다 — node:net 없이 (Workers 번들용).
// Node 경로(platform/links-fetch.ts)는 node:net의 BlockList를 그대로 쓰고, 이 파일은 같은 표를 직접 계산한다.
// test/ip-ranges.test.ts가 두 구현이 같은 답을 내는지 많은 주소로 견준다.

/** "1.2.3.4" → 숫자 4개, 아니면 null (앞의 0 · 8진수 표기는 주소로 보지 않는다 — node:net.isIP와 같다) */
function v4Parts(s: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return null;
  const n = m.slice(1).map((x) => (x.length > 1 && x.startsWith('0') ? NaN : Number(x)));
  return n.every((x) => x >= 0 && x <= 255) ? n : null;
}

/** IPv6 → 16비트 8개, 아니면 null (끝에 점 표기 IPv4가 붙을 수 있다) */
function v6Groups(input: string): number[] | null {
  let s = input.replace(/%[^\s%]+$/, ''); // fe80::1%eth0 — 구역 표시는 떼고 본다 (node:net.isIP도 받아 준다)
  if (!s.includes(':') || /[^0-9a-fA-F:.]/.test(s)) return null;
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (dotted) { const n = v4Parts(dotted[2]!); if (!n) return null; s = `${dotted[1]}${((n[0]! << 8) | n[1]!).toString(16)}:${((n[2]! << 8) | n[3]!).toString(16)}`; }
  if (s.split('::').length > 2) return null;
  const [head, tail] = s.includes('::') ? (s.split('::') as [string, string]) : [s, null];
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const ok = (g: string) => /^[0-9a-fA-F]{1,4}$/.test(g);
  if (![...h, ...t].every(ok)) return null;
  if (tail === null) return h.length === 8 ? h.map((g) => parseInt(g, 16)) : null;
  if (h.length + t.length > 7) return null;
  return [...h, ...Array(8 - h.length - t.length).fill('0'), ...t].map((g) => parseInt(g, 16));
}

export function isIP(s: string): 0 | 4 | 6 { return v4Parts(s) ? 4 : v6Groups(s) ? 6 : 0; }

const V4_BLOCKED: [string, number][] = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]];
const V6_BLOCKED: [string, number][] = [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]];

const v4Num = (p: number[]) => ((p[0]! * 256 + p[1]!) * 256 + p[2]!) * 256 + p[3]!;
const v6Big = (g: number[]) => g.reduce((acc, x) => (acc << 16n) | BigInt(x), 0n);
const v4Ranges = V4_BLOCKED.map(([a, bits]) => ({ base: v4Num(v4Parts(a)!), bits }));
const v6Ranges = V6_BLOCKED.map(([a, bits]) => ({ base: v6Big(v6Groups(a)!), bits }));

/** 내부망 · 특수 용도 주소인지 (IP가 아니면 true — 모르면 막는다) */
export function isPrivateAddress(ip: string): boolean {
  const p4 = v4Parts(ip);
  if (p4) return inV4(v4Num(p4));
  const g = v6Groups(ip);
  if (!g) return true;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return inV4(g[6]! * 65536 + g[7]!); // ::ffff:127.0.0.1 · ::ffff:7f00:1 — v4로 풀어 본다
  const n = v6Big(g);
  return v6Ranges.some((r) => r.bits === 0 || n >> BigInt(128 - r.bits) === r.base >> BigInt(128 - r.bits));
}
function inV4(n: number): boolean {
  return v4Ranges.some((r) => Math.floor(n / 2 ** (32 - r.bits)) === Math.floor(r.base / 2 ** (32 - r.bits)));
}
