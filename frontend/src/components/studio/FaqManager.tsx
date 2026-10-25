import { Alert, Button, Field, Input, Textarea } from '@lefa/ui';
import { useEffect, useState } from 'react';
import { apiFetch, errorText } from '@/lib/client';
import type { Faq } from '@/lib/types';

type Row = { key: number; question: string; answer: string };
let k = 0;

/** Creator-written build Q&A shown next to the instructions (EXP-08). */
export function FaqManager({ creationId, disabled }: { creationId: string; disabled?: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => {
    apiFetch<{ items: Faq[] }>(`/creations/${creationId}/faqs`).then((r) => setRows(r.items.map((f) => ({ key: ++k, question: f.question, answer: f.answer }))), (e) => setMsg({ tone: 'danger', text: errorText(e) }));
  }, [creationId]);
  if (!rows) return msg ? <Alert tone="danger">{msg.text}</Alert> : <p className="lefa-muted">불러오는 중…</p>;
  const patch = (key: number, p: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {rows.map((r, i) => (
        <div key={r.key} className="lefa-stack" style={{ gap: 'var(--lefa-space-2)', borderBottom: '1px solid var(--lefa-border)', paddingBottom: 'var(--lefa-space-3)' }}>
          <Field label={`질문 ${i + 1}`}>{(id) => <Input id={id} value={r.question} maxLength={200} onChange={(e) => patch(r.key, { question: e.target.value })} disabled={disabled} />}</Field>
          <Field label="답변">{(id) => <Textarea id={id} rows={3} value={r.answer} maxLength={2000} onChange={(e) => patch(r.key, { answer: e.target.value })} disabled={disabled} />}</Field>
          {!disabled && <div><Button size="sm" variant="ghost" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>빼기</Button></div>}
        </div>
      ))}
      {!disabled && (
        <div className="lefa-row">
          <Button size="sm" variant="secondary" onClick={() => setRows([...rows, { key: ++k, question: '', answer: '' }])}>질문 추가</Button>
          <Button size="sm" disabled={rows.some((r) => !r.question.trim() || !r.answer.trim())} onClick={async () => {
            setMsg(null);
            try {
              await apiFetch(`/creations/${creationId}/faqs`, { method: 'PUT', body: { items: rows.map(({ question, answer }) => ({ question, answer })) } });
              setMsg({ tone: 'success', text: '조립 Q&A를 저장했어요.' });
            } catch (e) { setMsg({ tone: 'danger', text: errorText(e) }); }
          }}>저장</Button>
        </div>
      )}
    </div>
  );
}
