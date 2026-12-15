import { Alert, Button } from '@/ui';
import { useT } from '@/lib/i18n';
import '@/styles/plan.css';
import Link from '@/components/Link';
import { stamp } from './format';

type Snapshot = { takenAt: string; lines: number; pieces: number; left: number; leftPieces: number; conds: number };

// 09-10 계획이 만들어진 입력: 계획을 누른 순간의 줄(편집 반영)을 그대로 기억한다. 그 뒤에 고치면 계획이 오래됐다고 말한다
export function PlanInputNote({ listId, snapshot }: { listId: string; snapshot: Snapshot | null }) {
  const t = useT();
  if (!snapshot) return <p className="lf-caption lf-bp__fine">{t('This plan was made before Lefa kept its input, so it can’t say what it was made from.')}</p>;
  return (
    <p className="lf-caption lf-bp__fine">
      {t('Made from {lines} and {pieces} on {time}.', { lines: t.plural(snapshot.lines, 'line'), pieces: t.plural(snapshot.pieces, 'piece'), time: stamp(t, snapshot.takenAt) })}
      {snapshot.left > 0 && ` ${t('{lines} ({pieces}) left out.', { lines: t.plural(snapshot.left, 'line'), pieces: t.plural(snapshot.leftPieces, 'piece') })}`}
      {snapshot.conds > 0 && ` ${t.plural(snapshot.conds, 'line has its own condition.', 'lines have their own condition.')}`}
      {' '}<Link href={`/library/wanted/${listId}`} style={{ textDecoration: 'underline' }}>{t('Edit the list')}</Link>
    </p>
  );
}

export function StaleAlert({ onAgain, busy }: { onAgain: () => void; busy: boolean }) {
  const t = useT();
  return (
    <Alert tone="warning" title={t('This plan is out of date')} actions={<Button size="sm" variant="secondary" loading={busy} onClick={onAgain}>{t('Plan again')}</Button>}>
      {t('The list or My parts changed after it was made, so the prices and the file below don’t match what you have now. Plan again to bring them up to date.')}
    </Alert>
  );
}
