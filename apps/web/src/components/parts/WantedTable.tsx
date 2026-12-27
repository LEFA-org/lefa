import { useRouter } from '@/lib/navigation';
import { useRef, useTransition } from 'react';
import { NumberStepper, useToast } from 'ultima-ds';
import { setReceived } from '@/actions/parts';
import type { WantedLineRow } from '@api/lib/queries/parts';
import { useT } from '@/lib/i18n';
import { LineEditCell, useLineEdit } from '@/components/plan/LineEdit';
import type { LineState } from '@api/lib/parts/wanted-edits';

// 받은 만큼 적으면 그 수량이 내 부품에 들어간다(멈춘 뒤 한 번 저장)
export function WantedTable({ listId, lines, plan }: { listId: string; lines: WantedLineRow[]; plan?: { lines: Record<string, LineState>; ownedSubtracted: boolean } }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition(); const t = useT();
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const edit = useLineEdit(listId); // plan: 계획 전 줄 편집 (09-10)
  const save = (l: WantedLineRow, n: number) => {
    const k = `${l.part}:${l.color}`; clearTimeout(timers.current.get(k));
    timers.current.set(k, setTimeout(() => start(async () => { const r = await setReceived(listId, l.part, l.color, n); if (r?.error) toast({ title: r.error, tone: 'danger' }); router.refresh(); }), 600));
  };
  return (
    <table className="lf-table lf-inv lf-inv--wanted" aria-busy={pending || edit.pending || undefined}>
      <thead><tr><th>{t('Part')}</th><th>{t('Colour')}</th><th className="lf-num">{t('Need')}</th><th>{t('Received')}</th><th className="lf-num">{t('In My parts now')}</th>{plan && <th>{t('For the plan')}</th>}</tr></thead>
      <tbody>
        {lines.map((x) => (
          <tr key={`${x.part}:${x.color}`} data-done={x.received >= x.qty ? '' : undefined} data-off={plan?.lines[`${x.part}:${x.color}`]?.left ? '' : undefined}>
            <td><a href={`/parts/${encodeURIComponent(x.part)}`} className="lf-partname">{x.name}</a><div className="lf-caption">#{x.part}</div></td>
            <td className="lf-nowrap"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: x.rgb }} />{x.colorName}</span></td>
            <td className="lf-num" data-label={t('Need')}>{x.qty}</td>
            <td data-label={t('Received')}><NumberStepper aria-label={t('Received {name}', { name: x.name })} defaultValue={x.received} min={0} max={x.qty} width={112} onChange={(n) => save(x, n)} /></td>
            <td className="lf-num" data-label={t('In My parts now')}>{x.haveNow}</td>
            {plan && plan.lines[`${x.part}:${x.color}`] && <td data-label={t('For the plan')}><LineEditCell x={x} st={plan.lines[`${x.part}:${x.color}`]!} save={edit.save} /></td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
