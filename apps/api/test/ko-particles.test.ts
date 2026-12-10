// 한국어 번역에 조사 자리표시(은(는) · 이(가) · 을(를) · (으)로 …)가 남지 않게 한다. 변수 뒤 조사는 받침에 따라 달라져서
// 자리표시로 쓰면 어색하다 — 문장을 바꿔서 피한다 (변수를 문장 끝이나 쌍점 뒤에 둔다). 웹에는 테스트 러너가 없어 여기서 읽는다
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';

const PLACEHOLDER = /(은\(는\)|는\(은\)|이\(가\)|가\(이\)|을\(를\)|를\(을\)|와\(과\)|과\(와\)|\(으\)로|\(이\)[가-힣]|\(을\)|\(를\)|\(은\)|\(는\)|\(과\)|\(와\))/;

describe('Korean catalog', () => {
  it('has no placeholder particles such as 은(는), 이(가), 을(를), (으)로', () => {
    const bad = Object.entries(CATALOGS.ko).filter(([, v]) => PLACEHOLDER.test(v)).map(([k, v]) => `${k} → ${v}`);
    expect(bad).toEqual([]);
  });
  it('the detector itself catches the known placeholders', () => {
    for (const s of ['@{handle}은(는) 쓸 수 있어요', '{n}이(가) 있어요', '{x}을(를) 지워요', '{email}(으)로 보냈어요', '{a}와(과) {b}']) expect(PLACEHOLDER.test(s)).toBe(true);
    for (const s of ['쓸 수 있는 핸들이에요: @{handle}', '{n}번째 링크는 https://로 시작해야 해요.']) expect(PLACEHOLDER.test(s)).toBe(false);
  });
});
