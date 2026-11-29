import { describe, expect, it } from 'vitest';
import { oauthSignature } from '../src/lib/bricklink';
import { arrival, priceOption } from '../src/lib/commerce/options';

describe('quote options pricing', () => {
  it('adds the markup to cart + shipping and splits it by market price × qty', () => {
    const p = priceOption([{ lineId: 'pin', qty: 40, weight: 25 }, { lineId: 'gear', qty: 8, weight: 320 }], 21_760, 2_900);
    // 목표: (21,760 + 2,900) × 1.35 = 33,291 → 33,300. 줄 단가는 10원 올림이라 합계는 목표 이상, 조금만
    expect(p.money.costKrw).toBe(24_660);
    expect(p.money.partsKrw).toBeGreaterThanOrEqual(33_300);
    expect(p.money.partsKrw - 33_300).toBeLessThan(10 * 48);
    const unit = Object.fromEntries(p.lines.map((l) => [l.lineId, l.sellUnitKrw]));
    expect(unit.gear! / unit.pin!).toBeCloseTo(320 / 25, 0); // 비율은 시세를 따른다
    for (const l of p.lines) expect(l.sellUnitKrw % 10).toBe(0);
    expect(p.money.totalKrw).toBe(p.money.partsKrw + p.money.shippingKrw);
  });
  it('spreads evenly when no prices are known and never goes below ₩10', () => {
    const p = priceOption([{ lineId: 'a', qty: 1000, weight: 1 }, { lineId: 'b', qty: 1, weight: 1 }], 100, 0);
    expect(p.lines.find((l) => l.lineId === 'a')!.sellUnitKrw).toBe(10);
    expect(p.lines.find((l) => l.lineId === 'b')!.sellUnitKrw).toBe(10);
  });
  it('estimates arrival from days to Lefa', () => {
    const from = new Date('2026-11-29T00:00:00Z');
    expect(arrival(4, from).text).toBe('6–8 days');
    expect(arrival(14, from).text).toBe('2–3 weeks');
    expect(arrival(14, from).from.toISOString().slice(0, 10)).toBe('2026-12-15');
  });
});

describe('BrickLink OAuth 1.0a', () => {
  it('signs like RFC 5849 (the well-known Twitter example)', () => {
    const sig = oauthSignature('POST', 'https://api.twitter.com/1.1/statuses/update.json', {
      status: 'Hello Ladies + Gentlemen, a signed OAuth request!', include_entities: 'true',
      oauth_consumer_key: 'xvz1evFS4wEEPTGEFPHBog', oauth_nonce: 'kYjzVBB8Y0ZFabxSWbWovY3uYSQ2pTgmZeNu2VS4cg', oauth_signature_method: 'HMAC-SHA1',
      oauth_timestamp: '1318622958', oauth_token: '370773112-GmHxMAgYyLbNEtIKZeRNFsMKPR9EyMZeS9weJAEb', oauth_version: '1.0',
    }, 'kAcSOqF21Fu85e7zjz7ZN2U4ZRhfV3WpwPAoE3Z7kBw', 'LswwdoUaIvS8ltyTt5jkRh4J50vUPVVHtR2YPi5kE');
    expect(sig).toBe('hCtSmYh+iHYCEqBWrE7C7hYmtUk=');
  });
});
