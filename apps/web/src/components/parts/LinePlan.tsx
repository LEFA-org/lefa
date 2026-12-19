import { Check, CircleAlert } from 'lucide-react';
import { useEffect, useId, useState, useTransition } from 'react';
import { clearPartConditions, setPartCondition } from '@/actions/part-checks';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { unitText } from '@/components/parts/PartsPrice';
import type { EditorLine } from '@api/lib/queries/part-checks';
import type { PartCondition } from '@lefa/db';

// 줄을 펼쳤을 때의 "이 줄만 바꿔요" (D37 A3): 새것 값과 중고 값을 나란히 보여 주고 하나를 고른다. 고른 것은 "따로 고른 줄"로 저장되고,
// "전체 설정으로"를 누르면 작품 전체 상태를 따른다. 한 줄 안에서 새것과 중고를 섞지 않는다. 중고 값은 이 줄을 중고로 바꿀 때 찾는다

export function LinePlan({ l, projectId }: { l: EditorLine; projectId: string }) {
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
  const value = (c: PartCondition) => unitText(t, c === 'new' ? l.price.alt.new : l.price.alt.used);
  const p = l.price;
  return (
    <div className="lf-pp__plan" data-testid="line-plan">
      <div className="lf-pp__planhead">
        <span className="lf-caption">{t('Change just this line')}</span>
        {l.picked && <button type="button" className="lf-pp__link" disabled={pending} onClick={() => { setLocal(null); run(null); }} data-testid="line-plan-reset">{t('Follow the whole list')}</button>}
      </div>
      <div className="lf-pp__picks" role="radiogroup" aria-label={t('Condition of this line')}>
        {(['new', 'used'] as const).map((c) => (
          <label key={c} className="lf-pp__pick" data-on={state === c || undefined}>
            <input type="radio" className="lf-visually-hidden" name={`pp-cond-${group}`} value={c} checked={state === c} disabled={pending} onChange={() => pick(c)} />
            <span className="lf-pp__pickname">{state === c && <Check size={16} aria-hidden />}{names[c]}</span>
            <b className="lf-pp__pickvalue">{value(c)}</b>
          </label>
        ))}
      </div>
      {pending && local === 'used' && <p className="lf-pp__note" role="status">{t('Looking up used prices…')}</p>}
      {!pending && state === 'used' && p.state === 'nostock' && <p className="lf-pp__note" data-tone="warning" data-testid="line-no-used"><CircleAlert size={16} aria-hidden />{t('No used listing was found for this line. The new price is shown next to it for comparison.')}</p>}
      {p.short && <p className="lf-pp__note" data-tone="warning" data-testid="line-short"><CircleAlert size={16} aria-hidden />{t('All listings together have {have}, but you need {need}. The missing pieces aren’t in the price.', { have: t.num(p.short.have), need: t.num(p.short.need) })}</p>}
      {error && <p className="lf-pp__note" role="alert" data-tone="warning"><CircleAlert size={16} aria-hidden />{t(error)}</p>}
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
