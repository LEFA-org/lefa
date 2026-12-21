import { Check, EyeOff, PaintBucket, RefreshCw, ScanEye, Tag as TagIcon, TrendingDown, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { applyProposal, keepOriginal, resetChanges, undoProposal } from '@/actions/plan-edits';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Button, useToast } from '@/ui';
import type { Proposal } from '@api/lib/parts/savings';
import '@/styles/plan-savings.css';

// 절약 제안 (D38 S3 · PRD S3): 무엇을 바꾸는지 · 얼마가 줄어드는지 · 외관과 조립에 어떤 영향이 있는지. 절감액이 큰 3개를 먼저, 나머지는 "모두 보기".
// 어느 것도 자동으로 적용하지 않는다 — 직접 누른 것만 구매 목록에 들어가고, 실행 취소 · 원본 조건으로 돌아가기로 거둘 수 있다. 3D 파일 · 공개 작품 · 원래 Wanted List는 그대로다.
// 금액은 서버가 같은 시세로 계획을 다시 계산한 차이다 — 여기서는 더하거나 다시 계산하지 않는다.

export type SavingsData = { proposals: Proposal[]; shown: string[]; combined: { saving: number; count: number } | null; approved: number; revisionId: string | null };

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
  const router = useRouter(); const { toast } = useToast(); const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, f: () => Promise<{ error?: string } | undefined>) => {
    setBusy(key); const r = await f().finally(() => setBusy(null));
    if (r?.error) { toast({ title: r.error, tone: 'danger' }); return false; }
    router.refresh(); return true;
  };
  return {
    busy,
    /** 계획이 오래됐으면(재고 · 편집이 바뀌었다) 제안은 옛 스냅샷 기준이라 적용하지 못한다. 되돌리기 · 초기화는 막지 않는다 */
    stale,
    apply: (id: string) => run(`apply:${id}`, () => applyProposal(listId, id)),
    undo: (id: string) => run(`undo:${id}`, () => undoProposal(listId, id)),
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

function Card({ p, fmt, a, onCheck, canCheck, alsoOthers }: { p: Proposal; fmt: (n: number) => string; a: SavingsActions; onCheck: (p: Proposal, btn: HTMLButtonElement) => void; canCheck: boolean; alsoOthers: boolean }) {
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
            <SavingText p={p} fmt={fmt} />
          </div>
        )}
      </div>
      <Impact p={p} />
      {p.status === 'applied' && <p className="lf-sv__state" role="status"><Check size={14} aria-hidden />{t('Applied to my purchase list')}</p>}
      {p.status === 'applied' && alsoOthers && <p className="lf-sv__cap" data-testid="sv-others">{t('Counted with your other changes, so the amounts may not add up.')}</p>}
      {p.status === 'kept' && <p className="lf-sv__state" data-tone="muted">{t('Original kept')}</p>}
      <div className="lf-sv__acts">
        {canCheck && <Button variant="secondary" leadingIcon={<ScanEye size={16} />} disabled={lock} onClick={(e) => onCheck(p, e.currentTarget)} data-testid="sv-check">{t('Check in 3D')}</Button>}
        {p.status === 'applied'
          ? <Button variant="ghost" loading={pending('undo')} disabled={lock} onClick={() => void a.undo(p.id)} data-testid="sv-undo">{t.ctx('Undo', 'savings')}</Button>
          : <>
            <Button variant="secondary" loading={pending('apply')} disabled={lock || a.stale} onClick={() => void a.apply(p.id)} data-testid="sv-apply">{t('Apply this change')}</Button>
            {p.status === 'kept'
              ? <Button variant="ghost" loading={pending('undo')} disabled={lock} onClick={() => void a.undo(p.id)} data-testid="sv-again">{t('Show again')}</Button>
              : <Button variant="ghost" loading={pending('keep')} disabled={lock} onClick={() => void a.keep(p.id)} data-testid="sv-keep">{t('Keep original')}</Button>}
          </>}
      </div>
    </article>
  );
}

/** 구매 계획 맨 위 "아낄 수 있는 방법": 적용한 것 + 절감액이 큰 제안 먼저, 나머지는 모두 보기 */
export function SavingsSection({ s, fmt, a, onCheck, canCheck }: { s: SavingsData; fmt: (n: number) => string; a: SavingsActions; onCheck: (p: Proposal, btn: HTMLButtonElement) => void; canCheck: boolean }) {
  const t = useT(); const [all, setAll] = useState(false);
  const first = s.proposals.filter((p) => s.shown.includes(p.id));
  const rest = s.proposals.filter((p) => !s.shown.includes(p.id));
  if (!s.proposals.length && !s.approved) return null;
  const shown = all ? s.proposals : first;
  const appliedN = s.proposals.filter((p) => p.status === 'applied').length;
  return (
    <section className="lf-sv" aria-labelledby="sv-h" data-testid="savings">
      <div className="lf-sv__head">
        <div className="lf-sv__ht">
          <h2 id="sv-h" className="lf-h2">{t('Ways to save')}</h2>
          <p className="lf-sv__cap">{t('The biggest savings come first. Check each in 3D, then apply it yourself.')}</p>
          {s.combined && !all && <p className="lf-sv__combo" data-testid="sv-combined">{t('Applying all {n} saves about {amount} more.', { n: t.num(s.combined.count), amount: fmt(s.combined.saving) })}</p>}
        </div>
        {(appliedN > 0 || s.approved > 0) && <Button variant="ghost" size="sm" loading={a.busy === 'reset'} disabled={a.busy !== null} onClick={() => void a.reset()} data-testid="sv-reset">{t('Back to the original conditions')}</Button>}
      </div>
      {a.stale && <p className="lf-sv__cap" role="status" data-testid="sv-stale">{t('Based on an earlier plan. Plan again, then apply.')}</p>}
      {!s.proposals.length && <p className="lf-sv__cap" data-testid="sv-none">{t('The changes you approved no longer match this plan. You can go back to the original conditions.')}</p>}
      <div className="lf-sv__list">
        {shown.map((p) => <Card key={p.id} p={p} fmt={fmt} a={a} onCheck={onCheck} canCheck={canCheck} alsoOthers={appliedN > 1} />)}
      </div>
      {rest.length > 0 && !all && <div><Button variant="secondary" onClick={() => setAll(true)} data-testid="sv-all">{t.ctx('See all · {n}', 'savings', { n: t.num(s.proposals.filter((p) => p.status !== 'applied').length) })}</Button></div>}
      <p className="lf-sv__cap">{t('Changes only affect your purchase list. The 3D file and the public work stay as they are.')} {t('Shipping, fees and tax are not included.')}</p>
    </section>
  );
}
