// BrickLink에서 바로 찾으면 매핑(Rebrickable 호출)을 거치지 않고, 못 찾으면 한 번만 바꿔 다시 찾는다
import { describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../src/cache';
import { BlMap } from '../src/blmap';
import { cfg } from './helpers';

const mkMap = (fetcher: typeof fetch, key = 'k') => new BlMap(cfg({ REBRICKABLE_API_KEY: key }), new MemoryStore(), fetcher, async () => { });

describe('withBlNo', () => {
  it('첫 시도가 ok이면 번호를 바꾸지 않고 한 번만 부른다', async () => {
    const f = vi.fn();
    const seen: string[] = [];
    const { r, blNo } = await mkMap(f as unknown as typeof fetch).withBlNo('3001', async (no) => { seen.push(no); return { ok: 1 } as { ok: number } | { notFound: true }; });
    expect(seen).toEqual(['3001']);
    expect(blNo).toBeNull();
    expect('ok' in r).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
  it('못 찾으면 Rebrickable external_ids.BrickLink로 한 번 바꿔 다시 찾고, 바꾼 번호를 알려 준다 (매핑은 저장해 다시 묻지 않는다)', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ external_ids: { BrickLink: ['3069'] } })));
    const m = mkMap(f as unknown as typeof fetch);
    const find = async (no: string) => (no === '3069' ? { ok: 'x' as const } : { notFound: true as const });
    expect(await m.withBlNo('3069b', find)).toMatchObject({ blNo: '3069' });
    expect(await m.withBlNo('3069b', find)).toMatchObject({ blNo: '3069' });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('키가 없으면 매핑 없이 그대로 notFound', async () => {
    const f = vi.fn();
    const { r, blNo } = await mkMap(f as unknown as typeof fetch, '').withBlNo('zzz', async () => ({ notFound: true as const }));
    expect(blNo).toBeNull(); expect('notFound' in r).toBe(true); expect(f).not.toHaveBeenCalled();
  });
});
