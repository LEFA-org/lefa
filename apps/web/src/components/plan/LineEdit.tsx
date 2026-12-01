import { useRef, useTransition } from 'react';
import { resetLineEdits, setLineEdit, type LineEditPatch } from '@/actions/plan-edits';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Button, NativeSelect, NumberStepper, Switch, useToast } from '@/ui';
import type { LineState } from '@api/lib/parts/wanted-edits';
import type { WantedLineRow } from '@api/lib/queries/parts';
import '@/styles/plan.css';

// 09-10 계획 전에 줄을 고른다: 빼기 · 계획에 쓸 수량 · 줄마다 조건. 원래 Wanted List(Need · Received)는 바뀌지 않는다 —
// 이 편집은 따로 저장되고, 계획은 누르는 순간의 편집을 그대로 가져간다. 내 부품이 얼마나 덮는지도 보인다
export function useLineEdit(listId: string) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const save = (x: { part: string; color: number }, patch: LineEditPatch) => start(async () => {
    const r = await setLineEdit(listId, x.part, x.color, patch); if (r?.error) toast({ title: r.error, tone: 'danger' }); router.refresh();
  });
  return { save, pending };
}

export function LineEditCell({ x, st, save, covers }: { x: WantedLineRow; st: LineState; save: (x: { part: string; color: number }, p: LineEditPatch) => void; covers: boolean }) {
  const t = useT(); const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const off = st.left !== null; const remaining = Math.max(0, x.qty - x.received);
  return (
    <div className="lf-wl">
      <Switch aria-label={t('Include {name} in the plan', { name: x.name })} checked={st.left !== 'excluded' && st.left !== 'received'} disabled={st.left === 'received'}
        onChange={(e) => save(x, { excluded: !e.currentTarget.checked })} />
      <span className="lf-wl__qty">
        <NumberStepper aria-label={t('Quantity to plan for {name}', { name: x.name })} defaultValue={off ? remaining : st.planQty} min={0} max={99999} width={112} disabled={off}
          onChange={(n) => { clearTimeout(timer.current); timer.current = setTimeout(() => save(x, { qty: n }), 600); }} />
      </span>
      <NativeSelect aria-label={t('Condition for {name}', { name: x.name })} value={st.edit?.condition ?? ''} disabled={off} onChange={(e) => save(x, { condition: (e.target.value || null) as 'new' | 'used' | 'any' | null })}>
        <option value="">{t('Plan’s default')}</option>
        <option value="new">{t.ctx('New', 'condition')}</option>
        <option value="used">{t('Used')}</option>
        <option value="any">{t.ctx('Any', 'condition')}</option>
      </NativeSelect>
      <span className="lf-wl__note">
        {st.left === 'received' ? t('All received')
          : st.left === 'excluded' ? t('Left out of the plan')
          : st.covered > 0 ? t('{n} covered by My parts — the plan buys {m}', { n: t.num(st.covered), m: t.num(Math.max(0, st.planQty - st.covered)) })
          : covers ? t('Plan buys {m}', { m: t.num(st.planQty) }) : t('Plan buys {m} — this list already left out what you own', { m: t.num(st.planQty) })}
      </span>
    </div>
  );
}

export function ResetEdits({ listId, count }: { listId: string; count: number }) {
  const t = useT(); const router = useRouter(); const [pending, start] = useTransition();
  if (!count) return null;
  return <Button size="sm" variant="ghost" loading={pending} onClick={() => start(async () => { await resetLineEdits(listId); router.refresh(); })}>{t.plural(count, 'edit') + ' · ' + t('Undo all')}</Button>;
}
