import { Check, CircleAlert } from 'lucide-react';
import { useEffect, useId, useState, useTransition } from 'react';
import { clearPartConditions, setPartCondition } from '@/actions/part-checks';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { priceText, unitText, type Fx } from '@/components/parts/PartsPrice';
import { StatusNote } from '@/components/parts/StatusNote';
import { compareSubtotal, lineStatuses } from '@/components/parts/studio-parts-status';
import type { EditorLine } from '@api/lib/queries/part-checks';
import type { PartCondition } from '@lefa/db';

// 줄을 펼쳤을 때의 "이 줄만 바꿔요" (D37 A3): 새것 값과 중고 값을 나란히 보여 주고 하나를 고른다. 고른 것은 "따로 고른 줄"로 저장되고,
// "전체 설정으로"를 누르면 작품 전체 상태를 따른다. 한 줄 안에서 새것과 중고를 섞지 않는다. 중고 값은 이 줄을 중고로 바꿀 때 찾는다

export function LinePlan({ l, projectId, fx = null, onChange }: { l: EditorLine; projectId: string; fx?: Fx; /** 재고 부족 카드의 다음 동작: 번호 · 색을 고치는 패널을 연다 */ onChange?: () => void }) {
  const t = useT(); const router = useRouter(); const group = useId(); // 표와 폰 카드가 둘 다 DOM에 있어, 같은 name이면 라디오가 서로의 선택을 지운다
  const [pending, start] = useTransition(); const [local, setLocal] = useState<PartCondition | null>(null); const [error, setError] = useState<string | null>(null);
  const state = local ?? l.cond;
  useEffect(() => { if (local && l.cond === local) setLocal(null); }, [l.cond, local]);
  const run = (next: PartCondition | null) => start(async () => {
    setError(null);
    let r: Awaited<ReturnType<typeof setPartCondition>>;
    try { r = await setPartCondition(projectId, l.part, l.colorCode, next); } catch { r = { error: 'Couldn’t calculate the prices. Try again.' }; }
    if (r?.error) { setLocal(null); setError(r.error); return; }
    router.refresh();
  });
  const pick = (c: PartCondition) => { if (c === state) return; setLocal(c); run(c); };
  const names: Record<PartCondition, string> = { new: t.ctx('New', 'condition'), used: t('Used') };
  const unit = (c: PartCondition) => (c === 'new' ? l.price.alt.new : l.price.alt.used);
  // 소계: 지금 쓰는 상태는 줄의 값 그대로, 다른 상태는 단가 × 수량 (한 줄 안에서 새것과 중고를 섞지 않는다).
  // 단가가 필요한 수량 전부를 채운 값이 아니면(재고 부족 · 일부만 확인) 확인된 수량만의 평균이라 소계를 만들지 않는다
  const sub = (c: PartCondition) => compareSubtotal(l.price, l.qty, c);
  const p = l.price; const kinds = lineStatuses(p, state);
  return (
    <div className="lf-pp__plan" data-testid="line-plan">
      <div className="lf-pp__planhead">
        <span className="lf-pp__planlabel">{t('Compare for this line only')}</span>
        {l.picked && <button type="button" className="lf-pp__link" disabled={pending} onClick={() => { setLocal(null); run(null); }} data-testid="line-plan-reset">{t('Follow the whole list')}</button>}
      </div>
      <div className="lf-pp__picks" role="radiogroup" aria-label={t('Condition of this line')}>
        {(['new', 'used'] as const).map((c) => (
          <label key={c} className="lf-pp__pick" data-on={state === c || undefined}>
            <input type="radio" className="lf-visually-hidden" name={`pp-cond-${group}`} value={c} checked={state === c} disabled={pending} onChange={() => pick(c)} />
            <span className="lf-pp__pickline"><span className="lf-pp__pickname">{state === c && <Check size={16} aria-hidden />}{names[c]}</span>
              <b className="lf-pp__pickvalue">{unit(c) === null ? '—' : <>{unitText(t, unit(c), fx)}<small>{t('/pc')}</small></>}</b></span>
            <span className="lf-pp__picksub">{t('Subtotal {amount}', { amount: priceText(t, sub(c), fx) })}</span>
          </label>
        ))}
      </div>
      {pending && local === 'used' && <p className="lf-pp__note" role="status">{t('Looking up used prices…')}</p>}
      {/* 지정 중고 없음: 새것 값으로 대신 치지 않는다. 새것으로 바꾸는 것은 이 단추를 눌러 승인할 때만 */}
      {!pending && kinds.includes('noused') && <StatusNote kind="noused" compact onAction={() => pick('new')} />}
      {kinds.includes('short') && p.short && <StatusNote kind="short" compact facts={{ have: p.short.have, need: p.short.need }} onAction={onChange} />}
      {error && <p className="lf-pp__note" role="alert" data-tone="warning"><CircleAlert size={16} aria-hidden />{t(error)}</p>}
      <p className="lf-caption">{t('Picking Used here is saved as an own choice. If a number or colour is wrong, use Change.')}</p>
    </div>
  );
}

/** "전부 바꾸기 / 내가 고른 건 두기" (D37 A4): 전체 상태를 바꿨는데 줄마다 따로 고른 것이 있을 때 한 줄로 묻는다 */
export function BulkAsk({ cond, picked, projectId, onDone }: { cond: PartCondition; picked: number; projectId: string; onDone: () => void }) {
  const t = useT(); const router = useRouter(); const [pending, start] = useTransition();
  const all = () => start(async () => { await clearPartConditions(projectId); onDone(); router.refresh(); });
  return (
    <div className="lf-pp__bulk" role="group" aria-label={t(cond === 'used' ? 'You picked {n} lines yourself. Switch all of them to used?' : 'You picked {n} lines yourself. Switch all of them to new?', { n: t.num(picked) })} data-testid="bulk-ask">
      <span className="lf-pp__mark" data-tone="warning" aria-hidden><CircleAlert size={18} /></span>
      <span className="lf-grow">{t(cond === 'used' ? 'You picked {n} lines yourself. Switch all of them to used?' : 'You picked {n} lines yourself. Switch all of them to new?', { n: t.num(picked) })}</span>
      <div className="lf-row lf-pp__bulkbtns">
        <button type="button" className="ult-button" data-variant="primary" data-size="md" disabled={pending} onClick={all} data-testid="bulk-all"><span className="ult-button__label">{t('Switch all')}</span></button>
        <button type="button" className="ult-button" data-variant="secondary" data-size="md" disabled={pending} onClick={onDone} data-testid="bulk-keep"><span className="ult-button__label">{t('Keep my picks')}</span></button>
      </div>
    </div>
  );
}
