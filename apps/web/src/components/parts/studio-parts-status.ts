// 화면의 t()에서 쓰는 부분만 (서버 테스트가 화면 코드를 끌어오지 않게 lib/i18n을 가져오지 않는다 — 진짜 T가 그대로 들어간다)
export type T = ((s: string, vars?: Record<string, string | number>) => string) & { num: (n: number) => string };

// 공통 상태 7가지 (D38 · PRD §3): Studio 부품 탭 · 구매 계획 · 내보내기가 같은 문구와 다음 동작을 쓴다.
// 순수 함수만 둔다(서버 테스트가 그대로 부른다): 어떤 상태인지 판정하고, 문구와 다음 동작을 정한다. 화면은 StatusNote.tsx.
// 규칙: 모든 상태에 아이콘 + 글자(색만으로 구분하지 않기) · 다음 동작은 하나 · 이전 결과는 그대로 · 승인 전에는 아무것도 바꾸지 않는다.
// 문구는 i18n/{ko,ja}/studio-parts-status.ts (영어 문장이 키). 금액은 호출한 쪽이 화면 언어로 만든 글자를 넘긴다(여기서 계산하지 않는다).

export type StatusKind = 'before' | 'partial' | 'nodetail' | 'short' | 'noused' | 'limit' | 'changed';
export type StatusTone = 'info' | 'warning' | 'danger';
/** 다음 동작: 화면이 어떤 버튼으로 이을지는 호출한 쪽이 정한다 */
export type StatusAction = 'calculate' | 'show-unconfirmed' | 'retry-detail' | 'other-conditions' | 'compare-new' | 'retry-remaining' | 'show-changed';
export type StatusIcon = 'calculator' | 'alert' | 'scan' | 'box' | 'box-search' | 'alarm' | 'trend';

/** 문구에 들어가는 값. 상태마다 쓰는 것만 채운다 */
export type StatusFacts = {
  /** before: 가격을 확인할 수 있는 부품 종류 수 */ kinds?: number;
  /** partial: 확인한 부분의 합계(화면 언어의 금액 글자) · 확인한 수량 · 전체 수량 · 미확인 수량 */ amount?: string; have?: number; total?: number; missing?: number;
  /** nodetail: 참고용 최저 매물가(금액 글자). 없으면 문장에서 뺀다 */ reference?: string | null;
  /** short: 필요한 수 · 확인한 수 (부족은 need − have) */ need?: number;
  /** limit: 이번에 확인한 종류 · 전체 종류 · 다시 조회할 수 있는 종류 · 한도가 풀리는 시각(이미 화면 언어로 만든 글자, 모르면 비움) */ checked?: number; kindsTotal?: number; remaining?: number; retryAt?: string | null;
  /** changed: 지난 계산과 달라진 금액(절댓값, 금액 글자)과 방향 */ delta?: string; direction?: 'up' | 'down';
};

export type StatusSpec = { kind: StatusKind; tone: StatusTone; icon: StatusIcon; action: StatusAction };
/** 7가지의 모양과 다음 동작 (PNG 15). 톤: 안내(info) · 주의(warning) · 오류(danger) */
export const STATUS: Record<StatusKind, StatusSpec> = {
  before: { kind: 'before', tone: 'info', icon: 'calculator', action: 'calculate' },
  partial: { kind: 'partial', tone: 'warning', icon: 'alert', action: 'show-unconfirmed' },
  nodetail: { kind: 'nodetail', tone: 'warning', icon: 'scan', action: 'retry-detail' },
  short: { kind: 'short', tone: 'warning', icon: 'box', action: 'other-conditions' },
  noused: { kind: 'noused', tone: 'warning', icon: 'box-search', action: 'compare-new' },
  limit: { kind: 'limit', tone: 'danger', icon: 'alarm', action: 'retry-remaining' },
  changed: { kind: 'changed', tone: 'info', icon: 'trend', action: 'show-changed' },
};
/** 한 화면에 여러 개가 겹치면 위쪽부터 하나만 크게 보여 준다 (다음 동작 하나) */
export const STATUS_ORDER: StatusKind[] = ['limit', 'noused', 'short', 'nodetail', 'partial', 'changed', 'before'];

// ── 판정 (입력은 서버가 준 견적 · 줄 값에서 필요한 필드만)

type Missing = { out_of_stock: number; detail_unconfirmed: number; not_looked_up: number; needs_mapping: number };
export type EstimateFacts = {
  /** 확인한 수량의 합 (없으면 null) */ total: number | null;
  calc: { fullPartsTotal: number | null; pricedQty: number; unpricedQty: number; buyQty: number; kinds: { total: number; priced: number; unpriced: number }; missingByReason: Missing; detailRetryAt: string | null };
};
/** 작품 전체 수준: 계산 전 · 일부 계산 · 한도 · 오류 (줄 단위 상태는 lineStatuses) */
export function estimateStatuses(e: EstimateFacts, opts: { now?: number; /** 방금 받은 응답: 한도 · 오류로 일부만 확인했다 */ limited?: boolean } = {}): StatusKind[] {
  const out: StatusKind[] = [];
  const now = opts.now ?? Date.now();
  const none = e.total === null && e.calc.pricedQty === 0;
  if (none) out.push('before');
  else if (e.calc.fullPartsTotal === null) out.push('partial');
  // 한도 · 오류: 방금 응답이 말해 주거나, 상세 재조회를 기다리는 시각이 아직 남았다(그때까지 다시 묻지 않는다)
  if (!none && (opts.limited || (e.calc.detailRetryAt !== null && Date.parse(e.calc.detailRetryAt) > now))) out.push('limit');
  return sortStatuses(out);
}

export type LineFacts = {
  state: 'priced' | 'partial' | 'nostock' | 'unknown'; cond: 'new' | 'used'; short: { have: number; need: number } | null;
  missing: Missing; referenceMin: number | null; detailRetryable?: boolean;
};
/** 줄 하나: 지정 중고 없음 · 재고 부족 · 매물 상세 없음 (지정 중고 없음이면 재고 부족은 따로 세우지 않는다). wantedCond는 이 줄에 정해 둔 상태 */
export function lineStatuses(p: LineFacts, wantedCond: 'new' | 'used'): StatusKind[] {
  const out: StatusKind[] = [];
  const noused = wantedCond === 'used' && p.state === 'nostock';
  if (noused) out.push('noused'); // 새것 값으로 대신 치지 않는다 — 비교는 승인한 뒤에. 이때는 out_of_stock · short도 같이 채워지지만 이유는 "지정 중고 없음" 하나다
  else if (p.short || p.missing.out_of_stock > 0) out.push('short');
  if (p.missing.detail_unconfirmed > 0) out.push('nodetail');
  return sortStatuses(out);
}

/** 새것/중고 비교 카드의 소계: 전량을 채운 값만 금액으로, 아니면 null(—). 지금 쓰는 상태는 줄의 소계 그대로, 다른 상태는 단가 × 수량이지만
 *  alt 단가는 확인된 수량만의 평균이라 필요한 수량 전부를 채웠을 때(altFull)만 곱한다 */
export function compareSubtotal(p: { cond: 'new' | 'used'; state: LineFacts['state']; subtotal: number | null; alt: Record<'new' | 'used', number | null>; altFull: Record<'new' | 'used', boolean> }, qty: number, c: 'new' | 'used'): number | null {
  if (c === p.cond) return p.state === 'priced' ? p.subtotal : null;
  const unit = p.alt[c]; return unit !== null && p.altFull[c] ? unit * qty : null;
}

export const sortStatuses = (kinds: StatusKind[]): StatusKind[] => STATUS_ORDER.filter((k) => kinds.includes(k));
/** 겹칠 때 크게 보여 줄 하나 (없으면 null) */
export const primaryStatus = (kinds: StatusKind[]): StatusKind | null => sortStatuses(kinds)[0] ?? null;

// ── 문구 (영어 문장이 키: i18n/{ko,ja}/studio-parts-status.ts)

export type StatusText = { label: string; tone: string; message: string; action: string; note: string };

export const toneLabel = (t: T, tone: StatusTone): string => (tone === 'danger' ? t('Error') : tone === 'warning' ? t('Caution') : t('Info'));

/** 상태 한 가지의 글자 전부 (라벨 · 톤 이름 · 본문 · 다음 동작 · 보조 설명). 값이 모자라면 있는 만큼만 쓴다 */
export function statusText(t: T, kind: StatusKind, f: StatusFacts = {}): StatusText {
  const n = (v: number | undefined) => t.num(v ?? 0);
  const spec = STATUS[kind]; const tone = toneLabel(t, spec.tone);
  switch (kind) {
    case 'before': return { tone, label: t('Not calculated yet'), message: t('Prices for {n} kinds can be checked.', { n: n(f.kinds) }), action: t('Calculate prices'), note: t('It shows “No price yet” instead of an amount. It is never written as 0.') };
    case 'partial': return { tone, label: t('Partly calculated'), message: t('Checked so far: {amount} · {have}/{total} pieces · {missing} not confirmed', { amount: f.amount ?? '—', have: n(f.have), total: n(f.total), missing: n(f.missing) }), action: t('See unconfirmed lines'), note: t('The total saving rate is hidden. Only the sum of what was checked is shown.') };
    case 'nodetail': return { tone, label: t('No listing detail'), message: [t('Unit prices by quantity can’t be checked.'), f.reference ? t('Lowest listed price: {amount}', { amount: f.reference }) : ''].filter(Boolean).join(' '), action: t('Check the listing details again'), note: t('The lowest listed price is a reference only. It is not added to the total.') };
    case 'short': { const need = f.need ?? 0; const have = Math.min(f.have ?? 0, need); return { tone, label: t('Not enough stock'), message: t('Only {have} of the {need} needed were found. {short} more are needed.', { have: t.num(have), need: t.num(need), short: t.num(need - have) }), action: t('See other conditions or colours'), note: t('The wanted quantity is never reduced. The missing quantity is shown separately.') }; }
    case 'noused': return { tone, label: t('No used listing'), message: t('No used listing found. Compare with New?'), action: t('Compare with New'), note: t('Nothing changes until you approve.') };
    case 'limit': return { tone, label: t('Limit reached or error'), message: [t('Checked {checked}/{total} kinds this time. You can try the other {remaining} again.', { checked: n(f.checked), total: n(f.kindsTotal), remaining: n(f.remaining) }), f.retryAt ? t('Try again after {time}.', { time: f.retryAt }) : ''].filter(Boolean).join(' '), action: t('Try the other {n} again', { n: n(f.remaining) }), note: t('The earlier result stays. If the limit reset time is known, it is shown.') };
    case 'changed': return { tone, label: t('Price changed'), message: t(f.direction === 'down' ? 'It went down {amount} since the last calculation.' : 'It went up {amount} since the last calculation.', { amount: f.delta ?? '—' }), action: t('See changed lines'), note: t('It is never counted as a saving. The earlier price is shown on each line.') };
  }
}
