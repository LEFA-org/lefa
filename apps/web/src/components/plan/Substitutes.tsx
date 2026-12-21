import { useState } from 'react';
import { setSubstitution, setSubstitutionsOfKind } from '@/actions/plan-edits';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Button, Tag, useToast } from '@/ui';
import type { Alt, AltKind, Buy, PlanLine, SubDiff } from '@api/lib/parts/optimize';
import type { SubSummary } from '@api/lib/parts/substitutes';
import '@/styles/plan.css';
import { Stock } from './Stock';

// 09-09 대체 부품: 계획은 원래 번호 · 색으로 사고, 더 싸거나 구하기 쉬운 대체를 제안으로 낸다. 줄마다 직접 승인한 것만 계획과 BrickLink 파일에 들어간다.
// 무엇이 다른지(모양 · 색 · 연결 · 안전)를 줄 옆에 보여 준다 — 카탈로그가 모르는 것은 모른다고 쓴다. 원래 Wanted List · BOM은 그대로
export const kindLabel = (t: T, k: AltKind) => ({ mould: t('Other mould'), alias: t('Renamed in LDraw'), colour: t('Other colour for a hidden part') })[k];
const KINDS: AltKind[] = ['mould', 'alias', 'colour'];

function Diff({ d, rgb, fromColor, toColor }: { d: SubDiff; rgb: Record<number, string>; fromColor: number | null; toColor: number | null }) {
  const t = useT();
  const sw = (c: number | null) => <span className="lf-swatch lf-swatch--sm" style={{ background: c !== null ? rgb[c] : 'transparent' }} aria-hidden />;
  return (
    <dl className="lf-sub__diff" aria-label={t('What differs')}>
      <dt>{t('Shape')}</dt>
      <dd>{d.shape === 'same' ? t('Same part') : <>#{d.fromId} {d.fromName} → #{d.toId} {d.toName}<small>{d.shape === 'alias' ? t('The same part under its new LDraw number') : t('Another mould of the same part family')}</small></>}</dd>
      <dt>{t('Colour')}</dt>
      <dd>{d.colourChanged
        ? <><span className="lf-sub__swatch">{sw(fromColor)}{d.fromColour}</span> → <span className="lf-sub__swatch">{sw(toColor)}{d.toColour}</span>{d.hidden && <small>{t('Hidden inside the model, so the colour is not seen')}</small>}</>
        : <span className="lf-sub__swatch">{sw(fromColor)}{d.fromColour} · {t('same')}</span>}</dd>
      <dt>{t('Connection')}</dt>
      <dd>{d.shape === 'same' ? t('No change') : d.shape === 'alias' ? t('No change — same part') : <>{d.sameName ? t('LDraw gives both the same name.') : t('LDraw names them differently.')}<small>{t('LEFA has not compared how they connect. Check the studs, grooves and clips before you approve.')}</small></>}</dd>
      <dt>{t('Safety')}</dt>
      <dd>{d.shape === 'same' || d.shape === 'alias' ? t('No change — same part') : t('Not recorded in the catalog, so LEFA can’t compare it.')}</dd>
    </dl>
  );
}

function Money({ saving, fmt }: { saving: number | null; fmt: (n: number) => string }) {
  const t = useT();
  if (saving === null) return <span className="lf-caption">{t('The original has no price, so the difference can’t be told.')}</span>;
  if (saving > 0) return <b className="lf-sub__money" data-tone="success">{t('Saves about {amount}', { amount: fmt(saving) })}</b>;
  if (saving < 0) return <b className="lf-sub__money" data-tone="warning">{t('Costs about {amount} more, but is easier to find', { amount: fmt(-saving) })}</b>;
  return <span className="lf-caption">{t('Same price')}</span>;
}

function useSubAction() {
  const router = useRouter(); const { toast } = useToast(); const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<{ error?: string; message?: string } | undefined>) => {
    setBusy(true); const r = await f().finally(() => setBusy(false));
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else router.refresh();
  };
  return { busy, run };
}

/** 줄(자리) 하나의 제안 · 승인 */
export function SubstituteRow({ listId, l, b, rgb, fmt }: { listId: string; l: PlanLine; b: Buy; rgb: Record<number, string>; fmt: (n: number) => string }) {
  const t = useT(); const { busy, run } = useSubAction();
  const [open, setOpen] = useState(false);
  const approve = (altId: string | null) => run(() => setSubstitution(listId, l.part, l.color, b.hidden, altId));
  if (b.sub) {
    return (
      <div className="lf-subs"><div className="lf-sub" data-approved>
        <div className="lf-sub__head">
          <span className="lf-row" style={{ gap: 8, flexWrap: 'wrap' }}><Tag color="success">{t('Substitute approved')}</Tag><span>{kindLabel(t, b.sub.kind)} · #{b.sub.from.itemId} → #{b.itemId}</span></span>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => approve(null)}>{t('Use the original')}</Button>
        </div>
        <Diff d={b.sub.diff} rgb={rgb} fromColor={b.sub.from.color} toColor={b.color} />
        <p className="lf-caption">{t('Your list still says #{part} in {colour}. Only the BrickLink file uses the substitute.', { part: l.part, colour: l.colorName })}</p>
      </div></div>
    );
  }
  const best = b.alts.reduce<number | null>((m, a) => (a.saving !== null && a.saving > 0 && (m === null || a.saving > m) ? a.saving : m), null);
  return (
    <div className="lf-subs">
      <div className="lf-subs__bar">
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{best !== null ? t('{suggestions} · could save {amount}', { suggestions: t.plural(b.alts.length, 'substitute suggestion'), amount: fmt(best) }) : t.plural(b.alts.length, 'substitute suggestion')}</Button>
        <span className="lf-caption">{t('Not used until you approve it.')}</span>
      </div>
      {open && b.alts.map((a) => <AltCard key={a.id} a={a} l={l} b={b} rgb={rgb} fmt={fmt} busy={busy} onApprove={() => approve(a.id)} />)}
    </div>
  );
}

function AltCard({ a, l, b, rgb, fmt, busy, onApprove }: { a: Alt; l: PlanLine; b: Buy; rgb: Record<number, string>; fmt: (n: number) => string; busy: boolean; onApprove: () => void }) {
  const t = useT();
  return (
    <div className="lf-sub">
      <div className="lf-sub__head">
        <span className="lf-row" style={{ gap: 8, flexWrap: 'wrap' }}><Tag color="info">{kindLabel(t, a.kind)}</Tag><span>#{a.itemId} · {a.colorName} · {a.condition === 'U' ? t('Used') : a.condition === 'N' ? t.ctx('New', 'condition') : t.ctx('Any', 'condition')}</span></span>
        <Button size="sm" loading={busy} onClick={onApprove}>{t('Approve this substitute')}</Button>
      </div>
      <Diff d={a.diff} rgb={rgb} fromColor={l.color} toColor={a.color} />
      <div className="lf-row lf-row--wrap" style={{ gap: 16, alignItems: 'flex-start' }}>
        <div className="lf-stack" style={{ gap: 2 }}>
          <span className="lf-caption">{b.unit !== null ? t('Each {amount} · original {original}', { amount: a.unit !== null ? fmt(a.unit) : '—', original: fmt(b.unit) }) : t('Each {amount}', { amount: a.unit !== null ? fmt(a.unit) : '—' })}</span>
          <Money saving={a.saving} fmt={fmt} />
        </div>
        <Stock b={a} />
      </div>
    </div>
  );
}

/**
 * 계획 위 요약: 어떤 종류의 제안이 몇 개 있는지, 한꺼번에 승인(편의) · 거두기.
 * withSavings = 새 "아낄 수 있는 방법" 구역이 있는 계획: 거기서 금액을 같은 시세로 다시 계산해 보여 주므로 여기서는 (독립 절감액을 더한) 금액 문구와
 * 일괄 승인을 보이지 않는다 — 두 금액이 어긋나고, 색 변경을 3D로 확인하지 않고 한꺼번에 적용하게 되기 때문이다. 줄마다 승인과 거두기는 그대로다
 */
export function SubstitutesPanel({ listId, summary, fmt, withSavings = false }: { listId: string; summary: SubSummary; fmt: (n: number) => string; withSavings?: boolean }) {
  const t = useT(); const { busy, run } = useSubAction();
  const shown = KINDS.filter((k) => summary[k].offered > 0);
  if (!shown.length) return null;
  return (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('Substitutes to review')}>
      <h2 className="lf-h2">{t('Substitutes to review')}</h2>
      <p className="lf-caption">{withSavings ? t('Lefa found these in the parts catalog. Nothing changes until you approve it, line by line below. Your Wanted List and the model’s parts list stay as they are.') : t('Lefa found these in the parts catalog. Nothing changes until you approve it, line by line below — or approve a whole kind at once. Your Wanted List and the model’s parts list stay as they are.')}</p>
      <ul className="lf-subs__kinds">
        {shown.map((k) => { const s = summary[k]; return (
          <li key={k}>
            <span className="lf-stack" style={{ gap: 2 }}>
              <b className="lf-bp__strong">{kindLabel(t, k)}</b>
              <span className="lf-caption">{t.plural(s.offered, 'suggestion')} · {t('{n} approved', { n: t.num(s.approved) })}{!withSavings && s.saving > 0 ? ` · ${t('approving the rest could save {amount}', { amount: fmt(s.saving) })}` : ''}</span>
            </span>
            <span className="lf-row" style={{ gap: 8 }}>
              {s.approved > 0 && <Button size="sm" variant="ghost" loading={busy} onClick={() => run(() => setSubstitutionsOfKind(listId, k, false))}>{t('Remove approvals')}</Button>}
              {!withSavings && s.approved < s.offered && <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => setSubstitutionsOfKind(listId, k, true))}>{t('Approve all {n}', { n: t.num(s.offered - s.approved) })}</Button>}
            </span>
          </li>
        ); })}
      </ul>
    </section>
  );
}
