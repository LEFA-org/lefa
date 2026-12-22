import { Check, ChevronRight, CircleAlert, CircleDashed, Info, LoaderCircle, RefreshCw, ShoppingBag } from 'lucide-react';
import { useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { Button } from 'ultima-ds';
import { createWantedFromProject } from '@/actions/parts';
import { estimateWorkCost, refreshWorkCost } from '@/actions/part-checks';
import { REFRESH_UI } from './price-refresh-config';
import { stamp } from '@/components/plan/format';
import { isStaleReply } from '@/components/plan/coverage';
import { missingText, timeText } from '@/components/parts/PartChecks';
import { StatusNote } from '@/components/parts/StatusNote';
import { fxOf, totalText } from '@/components/parts/PartsPrice';
import { estimateStatuses, statusText } from '@/components/parts/studio-parts-status';
import { ActionButton } from '@/components/studio/ActionButton';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import type { CostEstimate } from '@api/lib/queries/part-checks';
import '@/styles/parts-summary.css';

// Studio 부품 탭 맨 위의 가격 요약 한 장 (D38 S1): 금액 · "계산 기준" · 시세를 본 때와 "다시 계산" · 범위 칩 · 기준 칩(D37 팝오버) · 주 버튼 하나.
// 주 버튼: 가격 계산 → (계산 중 120/208종) → 내 구매 비용 보기. 상태는 처음 · 계산 중 · 최신 · 일부 · 한도/오류(공통 상태 7가지의 같은 문구)
// 탭을 열 때 자동으로 묻지 않는다 — 버튼을 눌러야 BrickLink에 묻는다 (하루 한도를 아끼려고)

type Reply = { ok?: boolean; error?: string; message?: string; reason?: 'budget' | 'rate' | 'unavailable' | 'failed' | 'cooldown'; partial?: boolean; retryAt?: string; refreshAt?: string; counts?: { confirmed: number; total: number; remaining: number; unfillable: number } } | undefined;
/** 계산하는 동안 진행을 보여 주려고 이 간격으로 목록을 다시 읽는다 (시세가 캐시에 쌓이는 만큼 확인한 종류가 늘어난다) */
const POLL_MS = 2500;

export function PriceSummary({ e, connected, projectId, revisionId, refreshAt, refreshEveryMin, extraNote, menu, unpricedLines, onUnpriced, onBasis, onBusy, calcRef }: {
  e: CostEstimate; connected: boolean; projectId: string; revisionId: string;
  /** 시세 새로고침을 다시 할 수 있는 가장 이른 시각 (ISO). 지금 해도 되면 null */ refreshAt: string | null;
  /** 새로고침 간격(분, 서버 설정) — 문구용 */ refreshEveryMin: number;
  /** 필터 줄에서 온 안내 한 줄 (중고 시세를 못 물었을 때) */ extraNote?: string | null;
  /** 기준 칩: D37 팝오버(PriceMenu) */ menu: ReactNode;
  /** 값을 다 못 본 줄 수 · "미확인 항목 보기"를 눌렀을 때 */ unpricedLines: number; onUnpriced: () => void;
  /** "계산 기준" · 범위 칩을 눌렀을 때 (어림값 자세히) */ onBasis: () => void;
  /** 계산 중인지 알린다 (표가 아직 값이 없는 줄에 자리 표시를 그린다) */ onBusy?: (busy: boolean) => void;
  /** 줄 펼침의 "상세 다시 조회"가 같은 계산을 부르도록 */ calcRef?: { current: () => void };
}) {
  const t = useT(); const router = useRouter();
  const [pending, start] = useTransition(); const [reply, setReply] = useState<Reply>(undefined);
  const fx = fxOf(t, e); const at = timeText(t, e);
  // 가격 계산은 한 번에 하나: 계산 중에는 또 누르지 않는다. 계산하는 동안 기준 · 상태를 바꾸면(입력 해시가 달라진다) 늦게 온 응답이 새 선택을 덮지 않게 버린다 (T11)
  // 가드 열쇠는 시세 시각이 없는 "고른 것" 해시다: 계산 중 시세가 채워져 입력 해시가 바뀌어도 정상 응답을 버리지 않는다
  const busy = useRef(false); const live = useRef(e.calc.selectionHash); live.current = e.calc.selectionHash;
  // 기준 · 새것/중고 · 줄 설정을 바꾸면 지난 선택의 응답(한도 카드 · 잠금 · "이미 최신")은 지운다
  const seen = useRef(e.calc.selectionHash);
  useEffect(() => { if (seen.current !== e.calc.selectionHash) { seen.current = e.calc.selectionHash; setReply(undefined); } }, [e.calc.selectionHash]);
  const calc = () => {
    if (busy.current) return;
    busy.current = true; const sent = e.calc.selectionHash;
    start(async () => {
      setReply(undefined);
      let r: Reply;
      try { r = await estimateWorkCost(projectId, revisionId, e.basis); } catch { r = { error: 'Couldn’t calculate the prices. Try again.', reason: 'failed' }; }
      busy.current = false;
      if (!isStaleReply(sent, live.current)) setReply(r);
      router.refresh();
    });
  };
  if (calcRef) calcRef.current = calc;
  // 시세 새로고침 (2026-12-22): "다시 계산"과 하나로 합친 단추 — 이미 받은 시세도 다시 물어 값을 새로 계산한다. 작품마다 간격에 한 번 — 서버가 세고, 여기서는 풀리는 시각까지 단추를 잠그고 남은 시간을 보여 준다.
  // 서버 렌더에는 지금 시각을 쓰지 않는다 (맞추지 못한다): 풀리는 시각이 있으면 잠근 채로 그리고, 화면이 뜬 뒤에 남은 분을 센다
  const [until, setUntil] = useState<number | null>(refreshAt ? Date.parse(refreshAt) : null); const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setUntil(refreshAt ? Date.parse(refreshAt) : null); }, [refreshAt]);
  useEffect(() => {
    if (until === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), REFRESH_UI.tickMs);
    return () => clearInterval(id);
  }, [until]);
  const waitMs = until === null ? 0 : now === null ? 1 : Math.max(0, until - now); // 화면이 뜨기 전에는 잠근 채로
  const refresh = () => {
    if (busy.current || waitMs > 0 || locked) return;
    busy.current = true; const sent = e.calc.selectionHash;
    start(async () => {
      setReply(undefined);
      let r: Reply;
      try { r = await refreshWorkCost(projectId, revisionId, e.basis); } catch { r = { error: 'Couldn’t calculate the prices. Try again.', reason: 'failed' }; }
      busy.current = false;
      if (r?.refreshAt) { setUntil(Date.parse(r.refreshAt)); setNow(Date.now()); }
      if (!isStaleReply(sent, live.current)) setReply(r);
      router.refresh();
    });
  };
  const waitMin = Math.max(1, Math.ceil(waitMs / 60_000));
  useEffect(() => { onBusy?.(pending); }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps

  const priced = e.total !== null; const full = e.calc.fullPartsTotal !== null;
  const { kinds } = e.calc; const missing = missingText(t, e.calc.missingByReason);
  // 한도 · 속도 제한은 이 화면에서 더 눌러도 소용없다 — 이유가 보이는 채로 버튼을 잠근다
  const locked = reply?.reason === 'budget' || reply?.reason === 'rate' || reply?.reason === 'unavailable';
  const refreshBlocked = pending || locked || waitMs > 0;
  // 새로고침 단추: 계산 중 · 한도/속도 제한 · 간격 안에서는 막는다. 한도에 걸린 뒤에도 막혀 있는 것은 의도다(BrickLink에 더 물을 수 없다는 한도 카드가 이유를 보여 주고, 기준 · 상태를 바꾸거나 새로 고치면 풀린다). 처음 "가격 계산하기"도 같은 이유로 잠긴다
  const note = reply?.error ?? (reply?.partial || reply?.message === 'Prices are already up to date.' ? reply.message : undefined);
  const limitedReply = !!reply && (!!reply.reason || (reply.counts?.remaining ?? 0) > 0);
  const retryAt = reply?.retryAt ?? e.calc.detailRetryAt ?? null;
  const states = pending ? [] : estimateStatuses(e, { limited: limitedReply });
  const limitFacts = { checked: reply?.counts?.confirmed ?? kinds.priced, kindsTotal: reply?.counts?.total ?? kinds.total, remaining: reply?.counts?.remaining ?? kinds.unpriced, retryAt: retryAt && Date.parse(retryAt) > Date.now() ? stamp(t, retryAt) : null };
  const rate = fx && e.krw ? t.num(Math.round(e.krw.rate * 100) / 100) : null;
  const caption = at ? (rate ? t('Prices as of {time} · reference rate $1 = ₩{rate}', { time: at, rate }) : t('Prices as of {time}', { time: at })) : null;
  const pct = kinds.total ? Math.min(100, Math.round((kinds.priced / kinds.total) * 100)) : 0;
  const checking = t('Checking {n}/{m} kinds', { n: t.num(kinds.priced), m: t.num(kinds.total) });

  const coverage = pending ? t('Checking · {n}/{m} kinds', { n: t.num(kinds.priced), m: t.num(kinds.total) })
    : t('Prices checked {n}/{m} pieces · {k}/{kk} kinds', { n: t.num(e.calc.pricedQty), m: t.num(e.calc.buyQty), k: t.num(kinds.priced), kk: t.num(kinds.total) });
  const CoverageIcon = pending ? LoaderCircle : full ? Check : priced ? CircleAlert : CircleDashed;

  return (
    <section className="lf-ps" aria-label={t('Parts price for the whole work')} aria-busy={pending} data-state={pending ? 'busy' : full ? 'full' : priced ? 'partial' : 'none'}>
      <span className="lf-visually-hidden" role="status">{pending ? t('Checking prices…') : reply && !reply.error ? t(reply.message ?? 'Prices updated.') : ''}</span>
      <div className="lf-ps__top">
        <div className="lf-ps__main">
          <div className="lf-ps__head">
            <h2>{t('Parts price for the whole work')}</h2>
            <button type="button" className="lf-ps__link" onClick={onBasis}><Info size={14} aria-hidden />{t('How it’s calculated')}</button>
          </div>
          {!connected ? <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates. The parts list and exports still work.')}</p>
            : pending && !priced ? <>
              <b className="lf-ps__amount lf-ps__amount--soft">{t('Checking prices…')}</b>
              <span className="lf-ps__sub">{t('You can leave this page. Results already checked are kept.')}</span>
              <span className="lf-ps__bar" role="progressbar" aria-label={t('Checking prices…')} aria-valuemin={0} aria-valuemax={kinds.total} aria-valuenow={kinds.priced}><span style={{ width: `${pct}%` }} /></span>
            </>
            : priced && full ? <>
              <span className="lf-ps__row"><b className="lf-ps__amount" data-testid="price-total">{totalText(t, e, fx)}</b><span className="lf-ps__ship">{t('Shipping not included')}</span></span>
            </>
            : priced ? <>
              {/* 일부만 확인: 완성 합계처럼 보이는 큰 금액을 만들지 않는다 */}
              <b className="lf-ps__amount lf-ps__amount--partial" data-testid="price-partial">{t('Prices confirmed: {n}/{m} pieces', { n: t.num(e.calc.pricedQty), m: t.num(e.calc.buyQty) })}</b>
              <span className="lf-ps__sub" data-testid="price-confirmed">{t('Confirmed so far: {amount}', { amount: totalText(t, e, fx) })}</span>
              {missing && !pending && <span className="lf-ps__sub" data-testid="price-missing">{missing}</span>}
            </>
            : <>
              <b className="lf-ps__amount lf-ps__amount--soft">{t('No price yet')}</b>
              <span className="lf-ps__sub">{statusText(t, 'before', { kinds: kinds.total }).message}</span>
            </>}
          {connected && priced && caption && <span className="lf-ps__stamp"><span>{caption}</span></span>}
          {connected && pending && priced && <span className="lf-ps__sub">{t('Checking prices…')} {t('You can leave this page. Results already checked are kept.')}</span>}
        </div>
        {connected && <div className="lf-ps__cta">
          {priced
            ? <>
              <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId, 'plan')} variant="primary" size="lg" icon={<ShoppingBag size={16} />}>{t('See my purchase cost')}</ActionButton>
              <div className="lf-ps__refresh">
                {/* disabled 대신 aria-disabled: 누른 뒤 계산 중이거나 간격 안이어도 키보드 초점이 단추에 남는다 (disabled면 초점이 body로 간다) */}
                <Button variant="secondary" size="lg" leadingIcon={pending ? <LoaderCircle size={16} className="lf-ps__spin" /> : <RefreshCw size={16} />} aria-disabled={refreshBlocked || undefined} aria-busy={pending || undefined} aria-label={t('Refresh prices from BrickLink')} aria-describedby="lf-ps-refresh-note" data-testid="price-refresh" onClick={refresh}>{t('Refresh prices')}</Button>
                <span id="lf-ps-refresh-note" className="lf-ps__sub" data-testid="price-refresh-note" role={pending ? 'status' : undefined}>{pending ? checking : waitMs > 0 ? (now === null ? t('You can refresh the prices once every {n} min.', { n: t.num(refreshEveryMin) }) : t('You can refresh again in {n} min', { n: t.num(waitMin) })) : t('Gets the latest prices again. You can do this once every {n} min.', { n: t.num(refreshEveryMin) })}</span>
              </div>
            </>
            : <Button variant="primary" size="lg" loading={pending} disabled={pending || locked} leadingIcon={pending ? undefined : <ShoppingBag size={16} />} onClick={calc}>{pending ? checking : t('Calculate prices')}</Button>}
        </div>}
      </div>
      {connected && <div className="lf-ps__chips">
        <button type="button" className="lf-ps__chip" data-tone={pending ? undefined : full ? 'ok' : priced ? 'warn' : undefined} onClick={onBasis} data-testid="price-coverage">
          <CoverageIcon size={16} aria-hidden className={pending ? 'lf-ps__spin' : undefined} /><span>{coverage}</span><ChevronRight size={16} aria-hidden />
        </button>
        {menu}
      </div>}
      {connected && !pending && (states.includes('limit') || states.includes('partial') || note || extraNote || (reply?.counts && reply.counts.remaining === 0 && reply.counts.unfillable > 0)) && <div className="lf-ps__notes">
        {states.includes('limit') && <StatusNote kind="limit" facts={limitFacts} compact onAction={locked ? undefined : calc} />}
        {states.includes('partial') && !states.includes('limit') && <StatusNote kind="partial" compact facts={{ amount: totalText(t, e, fx), have: e.calc.pricedQty, total: e.calc.buyQty, missing: e.calc.unpricedQty }} onAction={unpricedLines > 0 ? onUnpriced : undefined} />}
        {reply?.counts && reply.counts.remaining === 0 && reply.counts.unfillable > 0 && <p className="lf-pp__note" role="status" data-testid="price-unfillable"><Info size={16} aria-hidden />{t('{n} kinds can’t be filled by looking them up again.', { n: t.num(reply.counts.unfillable) })}</p>}
        {extraNote && <p className="lf-pp__note" role="status" data-tone="warning"><CircleAlert size={16} aria-hidden />{t(extraNote)}</p>}
        {note && <p className="lf-pp__note" role={reply?.error ? 'alert' : 'status'} data-tone={reply?.error ? 'warning' : undefined}><CircleAlert size={16} aria-hidden />{t(note)}</p>}
      </div>}
    </section>
  );
}
