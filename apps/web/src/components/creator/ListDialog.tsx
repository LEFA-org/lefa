import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, Field, IconButton, Input, Textarea } from 'ultima-ds';
import { useT } from '@/lib/i18n';

// 등장인물 · 연표처럼 "몇 칸짜리 줄의 목록"을 고치는 창. 빈 첫 칸(key)은 저장할 때 서버가 버린다

export type ListField = { key: string; label: string; max: number; area?: boolean };

export function ListDialog<T extends Record<string, string>>({ title, rows: initial, fields, max, addLabel, onClose, onDone }: {
  title: string; rows: T[]; fields: ListField[]; max: number; addLabel: string; onClose: () => void; onDone: (rows: T[]) => void;
}) {
  const t = useT();
  const blank = () => Object.fromEntries(fields.map((f) => [f.key, ''])) as T;
  const [rows, setRows] = useState<T[]>(() => (initial.length ? initial : [blank()]));
  const set = (i: number, k: string, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={title} dismissible={false}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" onClick={() => onDone(rows.filter((r) => r[fields[0]!.key]?.trim() || r[fields[1]!.key]?.trim()))}>{t('Done')}</Button></>}>
      <ol className="lf-cs-list">
        {rows.map((r, i) => (
          <li key={i}>
            <div className="lf-cs-list__fields">
              {fields.map((f) => (
                <Field key={f.key} label={f.label}>
                  {f.area ? <Textarea rows={2} value={r[f.key]!} maxLength={f.max} onChange={(e) => set(i, f.key, e.currentTarget.value)} />
                    : <Input value={r[f.key]!} maxLength={f.max} onChange={(e) => set(i, f.key, e.currentTarget.value)} />}
                </Field>
              ))}
            </div>
            <IconButton variant="ghost" icon={<Trash2 size={16} />} aria-label={t('Remove row {n}', { n: i + 1 })} onClick={() => setRows(rows.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ol>
      <Button variant="secondary" leadingIcon={<Plus size={16} />} disabled={rows.length >= max} onClick={() => setRows([...rows, blank()])}>{addLabel}</Button>
    </Dialog>
  );
}
