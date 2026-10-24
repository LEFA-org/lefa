import { Alert, Button, Field, Modal, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { errorText } from './api';

export interface ActionOption { value: string; label: string; destructive?: boolean; variant?: 'primary' | 'secondary' | 'danger' }

/**
 * Note + action buttons for a review decision. Destructive choices go through a confirmation modal.
 * The server re-validates transitions and note requirements; this only gives faster feedback.
 */
export function ReviewAction({ options, noteLabel = '검토 의견', noteRequired = true, onSubmit }: {
  options: ActionOption[];
  noteLabel?: string;
  noteRequired?: boolean;
  onSubmit: (value: string, note: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ActionOption | null>(null);

  if (!options.length) return <p className="lefa-muted">이 상태에서 가능한 조치가 없습니다.</p>;

  async function run(opt: ActionOption) {
    setConfirm(null);
    if (noteRequired && !note.trim()) { setError(`${noteLabel}을(를) 입력해 주세요.`); return; }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(opt.value, note.trim());
      setNote('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lefa-stack">
      <Field label={noteLabel} hint={noteRequired ? '필수 — 처리 이력에 기록됩니다.' : undefined}>
        {(id, d) => <Textarea id={id} aria-describedby={d} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />}
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="lefa-row">
        {options.map((o) => (
          <Button key={o.value} size="sm" variant={o.variant ?? (o.destructive ? 'danger' : 'secondary')} disabled={busy}
            onClick={() => (o.destructive ? setConfirm(o) : void run(o))}>
            {o.label}
          </Button>
        ))}
      </div>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title="조치 확인">
        <div className="lefa-stack">
          <p>“{confirm?.label}” 조치를 실행할까요? 이 결정은 감사 로그에 남습니다.</p>
          <div className="lefa-row">
            <Button variant="danger" onClick={() => confirm && void run(confirm)}>실행</Button>
            <Button variant="secondary" onClick={() => setConfirm(null)}>취소</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
