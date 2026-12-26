// 접속자 IP: Node는 웹 서버가 정한 x-forwarded-for 첫 값, Workers는 cf-connecting-ip만 (x-forwarded-for는 클라이언트가 위조할 수 있다)
import { afterEach, describe, expect, it } from 'vitest';
import { clientIpOf } from '../src/lib/client-ip';
import { forceRuntime } from '../src/lib/runtime';

const h = (o: Record<string, string>) => new Headers(o);
afterEach(() => forceRuntime(null));

describe('clientIpOf', () => {
  it('Node: first x-forwarded-for value (set by the web server), unchanged from before', () => {
    expect(clientIpOf(h({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }))).toBe('1.2.3.4');
    expect(clientIpOf(h({ 'cf-connecting-ip': '9.9.9.9' }))).toBeNull();
    expect(clientIpOf(h({}))).toBeNull(); expect(clientIpOf(null)).toBeNull();
  });
  it('Workers: trusts only cf-connecting-ip', () => {
    forceRuntime('workers');
    expect(clientIpOf(h({ 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '1.2.3.4' }))).toBe('1.2.3.4');
    expect(clientIpOf(h({ 'x-forwarded-for': '6.6.6.6' }))).toBeNull(); // 위조된 머리는 무시
    expect(clientIpOf(h({ 'cf-connecting-ip': '2606:4700::1111' }))).toBe('2606:4700::1111');
    expect(clientIpOf(h({ 'cf-connecting-ip': 'not an ip; drop table' }))).toBeNull();
  });
});
