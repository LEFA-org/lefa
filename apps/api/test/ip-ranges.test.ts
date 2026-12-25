// Workers용 순수 IP 검사(lib/ip-ranges.ts)가 Node의 BlockList 구현(platform/links-fetch.ts)과 같은 답을 내는지 — Node 경로를 약하게 하지 않고 Workers 경로를 같은 표로 맞춘다
import { describe, expect, it } from 'vitest';
import * as workers from '../src/lib/ip-ranges';
import * as node from '../src/platform/links-fetch';

const fixed = [
  '0.0.0.0', '0.255.255.255', '1.0.0.0', '8.8.8.8', '10.0.0.1', '10.255.255.255', '11.0.0.0', '100.63.255.255', '100.64.0.0', '100.127.255.255', '100.128.0.0', '127.0.0.1', '127.255.255.255', '128.0.0.0',
  '169.253.255.255', '169.254.169.254', '169.255.0.0', '172.15.255.255', '172.16.0.0', '172.31.255.255', '172.32.0.0', '192.0.0.1', '192.0.1.0', '192.0.2.5', '192.88.99.1', '192.167.255.255', '192.168.1.1', '192.169.0.0',
  '198.17.255.255', '198.18.0.0', '198.19.255.255', '198.20.0.0', '198.51.100.9', '203.0.113.9', '203.0.114.0', '223.255.255.255', '224.0.0.1', '239.255.255.255', '240.0.0.0', '255.255.255.255', '93.184.216.34', '1.1.1.1',
  '::', '::1', '::2', '2606:4700:4700::1111', '2001:4860:4860::8888', '64:ff9b::1.2.3.4', '64:ff9b::808:808', '64:ff9b:1::1', '100::1', '100:0:0:1::1', '2001::1', '2001:0:1::1', '2001:db8::1', '2001:db9::1', '2002::1', '2003::1',
  'fc00::1', 'fdff::1', 'fe00::1', 'fe80::1', 'febf::1', 'fec0::1', 'feff::1', 'ff00::1', 'ff02::1', 'FE80::ABCD', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '::ffff:808:808', '::FFFF:10.0.0.1', '0:0:0:0:0:ffff:192.168.0.1',
  '::127.0.0.1', '::8.8.8.8', '::ffff:0:1.2.3.4', '1:2:3:4:5:6:7:8', '1:2:3:4:5:6:7::', '::2:3:4:5:6:7:8', '1::8', '2001:db8:0:0:0:0:0:1',
  // 주소가 아닌 것 — 모르면 막는다
  '', ' ', 'localhost', 'example.com', '1.2.3', '1.2.3.4.5', '256.1.1.1', '1.2.3.256', '01.2.3.4', '1.2.3.04', '0x7f.0.0.1', '2130706433', '1.2.3.-4', '::g', ':::', '1::2::3', '12345::1', '1:2:3:4:5:6:7:8:9', '[::1]', 'fe80::1%eth0', '::ffff:1.2.3', '::1.2.3.4.5',
];

function* random(n: number) {
  let s = 12345; const next = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s; };
  for (let i = 0; i < n; i++) {
    yield [next() & 255, next() & 255, next() & 255, next() & 255].join('.');
    const g = Array.from({ length: 8 }, () => (next() % 5 === 0 ? 0 : next() & 0xffff).toString(16));
    yield g.join(':');
    yield `::ffff:${[next() & 255, next() & 255, next() & 255, next() & 255].join('.')}`;
    yield `${(next() & 0xffff).toString(16)}::${(next() & 0xffff).toString(16)}`;
  }
}

describe('ip-ranges (Workers) agrees with the Node BlockList implementation', () => {
  it('classifies fixed boundary and malformed addresses the same way', () => {
    for (const ip of fixed) {
      expect(workers.isPrivateAddress(ip), `isPrivateAddress(${JSON.stringify(ip)})`).toBe(node.isPrivateAddress(ip));
      expect(workers.isIP(ip), `isIP(${JSON.stringify(ip)})`).toBe(node.isIP(ip));
    }
  });
  it('classifies 4000 pseudo-random v4 / v6 / mapped addresses the same way', () => {
    let n = 0;
    for (const ip of random(1000)) { expect(workers.isPrivateAddress(ip), ip).toBe(node.isPrivateAddress(ip)); expect(workers.isIP(ip), ip).toBe(node.isIP(ip)); n++; }
    expect(n).toBe(4000);
  });
  it('still blocks the classic SSRF targets', () => {
    for (const ip of ['127.0.0.1', '169.254.169.254', '10.1.2.3', '192.168.0.1', '::1', 'fe80::1', '::ffff:127.0.0.1', 'fd00::1']) expect(workers.isPrivateAddress(ip)).toBe(true);
    for (const ip of ['8.8.8.8', '2606:4700:4700::1111']) expect(workers.isPrivateAddress(ip)).toBe(false);
  });
});
