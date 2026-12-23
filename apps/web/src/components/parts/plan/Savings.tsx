import { Check, ChevronDown, EyeOff, PaintBucket, RefreshCw, ScanEye, Tag as TagIcon, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { applyAllProposals, applyProposal, keepOriginal, resetChanges, undoProposal } from '@/actions/plan-edits';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Button, useToast } from '@/ui';
import { SAVINGS } from '@api/lib/parts/savings-config';
import { splitProposals } from '@api/lib/parts/savings-view.logic';
import type { Proposal } from '@api/lib/parts/savings';
import '@/styles/plan-savings.css';

// 절약 제안 (D38 S3 · PRD S3): 무엇을 바꾸는지 · 얼마가 줄어드는지 · 외관과 조립에 어떤 영향이 있는지. 절감액이 큰 순서로 전부 이어서 보인다(접지 않는다). 적용한 제안은 목록에서 빠지고 알림의 "실행 취소"와 "원본 조건으로 돌아가기"로 거둔다.
// 어느 것도 자동으로 적용하지 않는다 — 직접 누른 것만 구매 목록에 들어가고, 실행 취소 · 원본 조건으로 돌아가기로 거둘 수 있다. 3D 파일 · 공개 작품 · 원래 Wanted List는 그대로다.
// 금액은 서버가 같은 시세로 계획을 다시 계산한 차이다 — 여기서는 더하거나 다시 계산하지 않는다.

export type SavingsData = { proposals: Proposal[]; combined: { saving: number; count: number } | null; approved: number; revisionId: string | null };

export function titleOf(t: T, p: Proposal): string {
  const n = t.num(p.qty);
  if (p.kind === 'colour') return t('Change {n} inner {part} from {from} to {to}', { n, part: p.name, from: p.from.colorName, to: p.to.colorName });
  if (p.kind === 'condition') return t('Buy {n} {part} as Used', { n, part: p.name });
  return t('Buy {n} {part} under the new number {id}', { n, part: p.name, id: p.to.itemId });
}
export const explainOf = (t: T, p: Proposal) => (p.kind === 'colour' ? t('These are positions we found hidden from outside. They may show if you open a moving part.')
  : p.kind === 'condition' ? t('Same shape as New. Used parts can have small marks.') : t('It is the same part under its new LDraw number, so nothing about the shape changes.'));
/** 3D 화면 제목에 쓰는 "무엇이 무엇으로": 색이면 빨강 → 검정, 중고면 새것 → 중고, 번호면 3023 → 3023c */
export function changeOf(t: T, p: Proposal): string {
  if (p.kind === 'colour') return `${p.from.colorName} → ${p.to.colorName}`;
  if (p.kind === 'condition') return `${t.ctx('New', 'condition')} → ${t('Used')}`;
  return `${p.from.itemId} → ${p.to.itemId}`;
}

/** 승인 · 되돌리기 · 원본 유지: 서버에 보내고 계획을 다시 읽는다. 실패하면 이유를 토스트로 */
export function useSavingsActions(listId: string, stale = false) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, f: () => Promise<{ error?: string } | undefined>) => {
    setBusy(key); const r = await f().finally(() => setBusy(null));
    if (r?.error) { toast({ title: r.error, tone: 'danger' }); return false; }
    router.refresh(); return true;
  };
  const undo = (id: string) => run(`undo:${id}`, () => undoProposal(listId, id));
  return {
    busy,
    /** 계획이 오래됐으면(재고 · 편집이 바뀌었다) 제안은 옛 스냅샷 기준이라 적용하지 못한다. 되돌리기 · 초기화는 막지 않는다 */
    stale,
    // 적용한 제안은 목록에서 사라지므로, 바로 거둘 수 있게 알림에 "실행 취소"를 건다
    apply: async (id: string) => {
      const ok = await run(`apply:${id}`, () => applyProposal(listId, id));
      if (ok) toast({ title: t('Applied to my purchase list'), tone: 'success', duration: SAVINGS.undoToastMs, action: { label: t.ctx('Undo', 'savings'), onClick: () => void undo(id) } });
      return ok;
    },
    /** 적용할 수 있는 제안을 한꺼번에 (같은 자리는 절감액이 큰 하나만). 알림의 "실행 취소"는 방금 적용한 것을 모두 거둔다 */
    applyAll: async () => {
      let ids: string[] = [];
      const ok = await run('apply-all', async () => { const r = await applyAllProposals(listId); ids = r.ids ?? []; return r; });
      if (ok) toast({ title: t('Applied {n} changes to my purchase list', { n: t.num(ids.length) }), tone: 'success', duration: SAVINGS.undoToastMs, action: { label: t.ctx('Undo', 'savings'), onClick: () => void run('undo-all', async () => { for (const id of ids) { const r = await undoProposal(listId, id); if (r?.error) return r; } return undefined; }) } });
      return ok;
    },
    undo,
    keep: (id: string) => run(`keep:${id}`, () => keepOriginal(listId, id)),
    reset: () => run('reset', () => resetChanges(listId)),
  };
}
export type SavingsActions = ReturnType<typeof useSavingsActions>;

/** 외관 · 조립 표시: 색만이 아니라 아이콘 + 글자 */
export function Impact({ p }: { p: Proposal }) {
  const t = useT();
  const look = p.look === 'hidden' ? t('Not visible from outside') : t('Same shape');
  return (
    <div className="lf-sv__badges">
      <span className="lf-sv__badge" data-testid="sv-look">{p.look === 'hidden' ? <EyeOff size={14} aria-hidden /> : <Check size={14} aria-hidden />}{t.ctx('Look', 'savings')} · {look}</span>
      <span className="lf-sv__badge" data-testid="sv-build"><Check size={14} aria-hidden />{t.ctx('Build', 'savings')} · {t.ctx('No change', 'savings')}</span>
    </div>
  );
}

/** 절감액: 양쪽 전량을 확인했으면 금액, 일부만 견줬으면 범위를 적는다 */
export function SavingText({ p, fmt }: { p: Proposal; fmt: (n: number) => string }) {
  const t = useT();
  if (p.saving === null || p.saving === 0) return null;
  if (p.saving < 0) return <span className="lf-sv__cap">{t('Extra cost')}</span>;
  return p.scope === 'partial'
    ? <span className="lf-sv__cap">{t('Saves about {amount} on the {kinds} that can be compared', { amount: fmt(p.saving), kinds: t.plural(p.kinds, 'kind') })}</span>
    : <span className="lf-sv__cap">{t('Saves about {amount}', { amount: fmt(p.saving) })}</span>;
}

const KIND_ICON = { colour: PaintBucket, condition: RefreshCw, alias: TagIcon } as const;

function Card({ p, fmt, a, onCheck, canCheck }: { p: Proposal; fmt: (n: number) => string; a: SavingsActions; onCheck: (p: Proposal, btn: HTMLButtonElement) => void; canCheck: boolean }) {
  const t = useT(); const Icon = KIND_ICON[p.kind];
  const lock = a.busy !== null; const pending = (k: string) => a.busy === `${k}:${p.id}`;
  const id = `sv-${p.id.replace(/[^a-z0-9]/gi, '_')}`;
  return (
    <article className="lf-sv__card" data-status={p.status} data-kind={p.kind} aria-labelledby={`${id}-t`} data-testid="sv-card">
      <div className="lf-sv__top">
        <span className="lf-sv__ic" aria-hidden><Icon size={20} /></span>
        <div className="lf-sv__txt">
          <h3 id={`${id}-t`} className="lf-sv__title">{titleOf(t, p)}</h3>
          <p className="lf-sv__why">{explainOf(t, p)}</p>
        </div>
        {p.saving !== null && p.saving !== 0 && (
          <div className="lf-sv__amt">
            <b className="lf-sv__sav" data-testid="sv-saving" data-more={p.saving < 0 ? '' : undefined}>{p.saving < 0 ? <TrendingUp size={16} aria-hidden /> : <TrendingDown size={16} aria-hidden />}{p.saving < 0 ? `+${fmt(-p.saving)}` : `−${fmt(p.saving)}`}</b>
            {/* 전량을 견준 절감액은 위 금액과 같은 숫자라 눈에는 한 번만 보인다 (화면 읽기 프로그램에는 글로 남긴다) */}
            {p.saving > 0 && p.scope !== 'partial' ? <span className="lf-sr">{t('Saves about {amount}', { amount: fmt(p.saving) })}</span> : <SavingText p={p} fmt={fmt} />}
          </div>
        )}
      </div>
      <div className="lf-sv__meta"><Impact p={p} />{p.status === 'kept' && <p className="lf-sv__state" data-tone="muted">{t('Original kept')}</p>}</div>
      <div className="lf-sv__acts">
        {canCheck && <Button size="sm" variant="secondary" leadingIcon={<ScanEye size={16} />} disabled={lock} onClick={(e) => onCheck(p, e.currentTarget)} data-testid="sv-check">{t('Check in 3D')}</Button>}
        <Button size="sm" variant="secondary" loading={pending('apply')} disabled={lock || a.stale} onClick={() => void a.apply(p.id)} data-testid="sv-apply">{t('Apply this change')}</Button>
        {p.status === 'kept'
          ? <Button size="sm" variant="ghost" loading={pending('undo')} disabled={lock} onClick={() => void a.undo(p.id)} data-testid="sv-again">{t('Show again')}</Button>
          : <Button size="sm" variant="ghost" loading={pending('keep')} disabled={lock} onClick={() => void a.keep(p.id)} data-testid="sv-keep">{t('Keep original')}</Button>}
      </div>
    </article>
  );
}

/** 적용한 변경 한 줄: 제목 · 금액(시세가 바뀌어 늘었으면 "추가 비용") · 실행 취소 */
function AppliedRow({ p, fmt, a }: { p: Proposal; fmt: (n: number) => string; a: SavingsActions }) {
  const t = useT();
  return (
    <li className="lf-sv__arow" data-testid="sv-applied-row">
      <span className="lf-sv__atxt"><span className="lf-sv__atitle">{titleOf(t, p)}</span><SavingText p={p} fmt={fmt} /></span>
      <Button variant="ghost" size="sm" loading={a.busy === `undo:${p.id}`} disabled={a.busy !== null} onClick={() => void a.undo(p.id)} data-testid="sv-undo">{t.ctx('Undo', 'savings')}</Button>
    </li>
  );
}

/** 구매 계획 맨 위 "아낄 수 있는 방법": 아직 적용하지 않은 제안을 절감액이 큰 순서로 전부 이어서 보인다. 적용한 것은 "적용한 변경" 줄로 옮겨 간다 */
export function SavingsSection({ s, fmt, a, onCheck, canCheck }: { s: SavingsData; fmt: (n: number) => string; a: SavingsActions; onCheck: (p: Proposal, btn: HTMLButtonElement) => void; canCheck: boolean }) {
  const t = useT();
  const { listed, applied } = splitProposals(s.proposals);
  const appliedN = Math.max(s.approved, applied.length);
  // 적용하거나 실행 취소하면 누른 단추가 사라진다 — 초점이 body로 떨어졌으면 "적용한 변경" 줄로 옮긴다
  const sum = useRef<HTMLElement>(null); const prevN = useRef(appliedN);
  useEffect(() => {
    if (prevN.current !== appliedN && appliedN > 0 && (!document.activeElement || document.activeElement === document.body)) sum.current?.focus({ preventScroll: true });
    prevN.current = appliedN;
  }, [appliedN]);
  if (!s.proposals.length && !s.approved) return null;
  return (
    <section className="lf-sv" aria-labelledby="sv-h" data-testid="savings">
      <div className="lf-sv__head">
        <div className="lf-sv__ht">
          <h2 id="sv-h" className="lf-h2">{t('Ways to save')}</h2>
          <p className="lf-sv__cap">{t('The biggest savings come first. Check each in 3D, then apply it yourself.')}</p>
          {s.combined && <p className="lf-sv__combo" data-testid="sv-combined">{t('Applying all {n} saves about {amount} more.', { n: t.num(s.combined.count), amount: fmt(s.combined.saving) })}</p>}
        </div>
        <div className="lf-sv__hact">
          {s.combined && <Button variant="primary" size="sm" loading={a.busy === 'apply-all'} disabled={a.busy !== null || a.stale} onClick={() => void a.applyAll()} data-testid="sv-apply-all">{t('Apply all {n}', { n: t.num(s.combined.count) })}</Button>}
          {appliedN > 0 && <Button variant="ghost" size="sm" loading={a.busy === 'reset'} disabled={a.busy !== null} onClick={() => void a.reset()} data-testid="sv-reset">{t('Back to the original conditions')}</Button>}
        </div>
      </div>
      {appliedN > 0 && (
        <details className="lf-sv__applied" data-testid="sv-applied">
          <summary ref={sum} data-testid="sv-applied-sum"><Check size={14} aria-hidden />{t('Applied changes · {n}', { n: t.num(appliedN) })}<ChevronDown size={16} aria-hidden /></summary>
          {applied.length > 0 && <ul className="lf-sv__alist">{applied.map((p) => <AppliedRow key={p.id} p={p} fmt={fmt} a={a} />)}</ul>}
          {appliedN > applied.length && <p className="lf-sv__cap">{t('Some changes you approved no longer match this plan. You can go back to the original conditions.')}</p>}
        </details>
      )}
      {a.stale && <p className="lf-sv__cap" role="status" data-testid="sv-stale">{t('Based on an earlier plan. Plan again, then apply.')}</p>}
      {!s.proposals.length && <p className="lf-sv__cap" data-testid="sv-none">{t('The changes you approved no longer match this plan. You can go back to the original conditions.')}</p>}
      {s.proposals.length > 0 && !listed.length && <p className="lf-sv__cap" data-testid="sv-empty">{t('No more ways to save right now.')}</p>}
      {listed.length > 0 && <div className="lf-sv__list" role="region" aria-label={t('Ways to save')} tabIndex={0} data-testid="sv-list">{listed.map((p) => <Card key={p.id} p={p} fmt={fmt} a={a} onCheck={onCheck} canCheck={canCheck} />)}</div>}
      <p className="lf-sv__cap">{t('Changes only affect your purchase list. The 3D file and the public work stay as they are.')} {t('Shipping, fees and tax are not included.')}</p>
    </section>
  );
}
