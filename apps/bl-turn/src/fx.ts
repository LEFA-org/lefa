// 통화 바꾸기 — 화면 통화와 다르게 물으면 ECB(Frankfurter) 환율로 (lefa의 lib/parts/market과 같은 소스). 기준 통화별로 하루씩 둔다
export type Convert = (amount: number, from: string, to: string) => Promise<number>;

export function makeConvert(fetcher: typeof fetch = fetch, now: () => number = Date.now): Convert {
  const rates = new Map<string, { at: number; to: Record<string, number> }>();
  const inflight = new Map<string, Promise<void>>();
  const load = async (base: string) => {
    const res = await fetcher(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}`, { signal: AbortSignal.timeout(10_000) });
    const body = await res.json().catch(() => ({})) as { rates?: Record<string, number> };
    if (!res.ok || !body.rates) throw new Error(`(turn) FX fetch failed: ${base} ${res.status}`); // ECB가 모르는 통화(TWD 등)는 여기서 실패한다
    rates.set(base, { at: now(), to: body.rates });
  };
  return async (amount, from, to) => {
    if (from === to) return amount;
    const hit = rates.get(from);
    if (!hit || now() - hit.at > 86_400_000) {
      let p = inflight.get(from);
      if (!p) { p = load(from).finally(() => inflight.delete(from)); inflight.set(from, p); }
      await p;
    }
    const r = rates.get(from)?.to[to];
    if (!r) throw new Error(`(turn) FX no rate ${from}->${to}`);
    return amount * r;
  };
}

const SIGNS: Record<string, string> = {
  'US $': 'USD', '$': 'USD', 'AU $': 'AUD', 'CA $': 'CAD', 'NZ $': 'NZD', 'HK $': 'HKD', 'SG $': 'SGD', 'MX $': 'MXN', 'NT $': 'TWD',
  '£': 'GBP', '€': 'EUR', 'R$': 'BRL', 'RM': 'MYR',
};
/** 화면의 통화 표기("US $", "AU $", "KRW")를 ISO 코드로 — 모르는 기호는 그대로 둔다 (그러면 환율 단계가 실패한다. 0으로 속이지 않는다) */
export const isoCurrency = (sign: string): string => { const t = sign.trim(); return SIGNS[t] ?? SIGNS[t.toUpperCase()] ?? t.toUpperCase(); };

/** "AU $0.004" · "EUR 0.0034" · "KRW 14" · "£0.01" -> { code: 'AUD', amount: 0.004 } — 못 읽으면 null */
export function parseMoney(s: string): { code: string; amount: number } | null {
  const m = /^\s*(.*?)\s*(-?\d[\d,]*(?:\.\d+)?)\s*$/.exec(s ?? '');
  if (!m) return null;
  const amount = Number(m[2]!.replace(/,/g, ''));
  const code = isoCurrency(m[1]!);
  return Number.isFinite(amount) && /^[A-Z]{3}$/.test(code) ? { code, amount } : null;
}
