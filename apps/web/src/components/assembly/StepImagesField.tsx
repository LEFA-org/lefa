// Studio: 버전의 단계마다 그림을 붙인다 (10-04, 선택). 붙인 단계는 Instructions · 조립 모드에서 그 그림이, 안 붙인 단계는 3D 단계가 보인다
import { ImagePlus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { removeStepImage, setStepImage, stepImageList, type StepImageList } from '@/actions/build';
import { useT } from '@/lib/i18n';
import { Button, useToast } from '@/ui';

export function StepImagesField({ revisionId }: { revisionId: string }) {
  const t = useT(); const { toast } = useToast();
  const [list, setList] = useState<StepImageList['steps'] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null); const target = useRef(0);
  const load = useCallback(async () => { const r = await stepImageList(revisionId); setList(r && 'steps' in r ? r.steps : []); }, [revisionId]);
  useEffect(() => { setList(null); if (open) void load(); }, [load, open]);
  const run = async (index: number, fn: () => Promise<{ error?: string; message?: string } | undefined>) => {
    setBusy(index);
    try { const r = await fn(); toast({ title: r?.error ?? r?.message ?? t.ctx('Saved', 'toast'), tone: r?.error ? 'danger' : 'success' }); await load(); } finally { setBusy(null); }
  };
  const have = list?.filter((x) => x.url).length ?? 0;
  return (
    <details className="lf-stepimgs" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary><b>{t('Step pictures')}</b> <span className="lf-caption">{t('Optional · steps without a picture show the 3D step')}</span></summary>
      {open && list === null && <p className="lf-caption">{t('Loading…')}</p>}
      {list && list.length > 0 && <p className="lf-caption">{t('{n} of {total} steps have a picture.', { n: have, total: list.length })}</p>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid="step-image-input"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const d = new FormData(); d.append('image', f); const idx = target.current; void run(idx, () => setStepImage(revisionId, idx, d)); }} />
      <ul className="lf-stepimgs__list">
        {list?.map((s) => (
          <li key={s.index} className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}>
            {s.url ? <img src={s.url} alt="" className="lf-stepimgs__thumb" /> : <span className="lf-stepimgs__thumb" aria-hidden />}
            <div className="lf-grow" style={{ minWidth: 0 }}><div>{t('Step {n}', { n: s.position })}</div><div className="lf-caption">{t.plural(s.parts, 'part')}</div></div>
            {s.url && <Button size="sm" variant="ghost" leadingIcon={<Trash2 size={14} />} loading={busy === s.index} onClick={() => void run(s.index, () => removeStepImage(revisionId, s.index))} aria-label={t('Remove the picture of step {n}', { n: s.position })}>{t('Remove')}</Button>}
            <Button size="sm" variant="secondary" leadingIcon={<ImagePlus size={14} />} loading={busy === s.index} onClick={() => { target.current = s.index; input.current?.click(); }} aria-label={t(s.url ? 'Replace the picture of step {n}' : 'Add a picture to step {n}', { n: s.position })}>{s.url ? t('Replace') : t('Add picture')}</Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
