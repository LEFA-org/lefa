// 결과를 계정에 보관하기 (ML-027 · API-10 · D-07): 다 된 내보내기가 어디 있는지("On this device" · "Saved to your account · expires …")와
// "Save to my account"(올리는 진행 · 실패하면 Try again) · "Delete from my account". 기본은 이 기기에만 — 누르기 전에는 아무것도 올리지 않는다.
// 작업 화면(MLS06d Ready)과 프로젝트의 Exports(MLS05)가 같이 쓴다. 공개 링크는 없다 — 받기는 주인만 (GET /api/media/outputs/:id/download)
import { Cloud, CloudUpload, HardDrive, Images, RefreshCw, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Alert, Button, Progress, useToast } from '@/ui';
import { deleteOutput } from '@/actions/media-outputs';
import { useConfirm } from '@/components/Confirm';
import { useT, type T } from '@/lib/i18n';
import { rpcUpload } from '@/lib/media/upload';
import { useRouter } from '@/lib/navigation';
import type { SaveResult, SavedOutput } from '@api/lib/media-outputs';
import { remainingBytes, sizeLabel, type OutputSpace } from '@api/lib/media-outputs-config';
import '@/styles/media-w2b.css';

const day = (t: T, iso: string) => t.date(iso, { month: 'short', day: 'numeric' });
/** "Saved to your account · expires Jan 6" */
export const savedLine = (t: T, s: SavedOutput) => t('Saved to your account · expires {date}', { date: day(t, s.expiresAt) });
/** 어디 있는지 한 줄: 이 기기 · 계정 · 둘 다 · 어디에도 없음 */
export const whereLine = (t: T, local: boolean, saved: SavedOutput | null | undefined) =>
  [local ? t('On this device') : null, saved ? savedLine(t, saved) : null].filter(Boolean).join(' · ') || t('Not on this device');
/** 계정 사본 내려받기 (Content-Disposition: attachment — 화면은 그대로 남는다) */
export const downloadSaved = (s: SavedOutput) => { window.location.assign(s.url); };
/** 다른 기기에서 보는 미리보기 주소 */
export const previewUrl = (s: SavedOutput) => `${s.url}?inline=1`;
/** "800 MB of 1 GB left" */
export const spaceLine = (t: T, s: OutputSpace) => t('{left} of {total} left in your account', { left: sizeLabel(remainingBytes(s)), total: sizeLabel(s.maxTotalBytes) });

/** onChanged: 보관 · 지우기 뒤에 다시 읽기 (없으면 지금 화면의 로더 — 편집기 위 내보내기 패널은 자기 데이터를 다시 받는다).
 *  saver: 바깥에서 쓰는 보관 상태 (결과 화면의 "작품에 쓰기"가 보관 단추를 갖는다 — 그때 여기서는 보관 단추 · 오류를 빼고 어디 있는지 · 지우기 · 공간만) */
type Props = { jobId: string; blob: Blob | null; name: string; saved: SavedOutput | null; space: OutputSpace; onChanged?: () => void; saver?: OutputSaver };

/** "Save to my account" 한 번: 올리는 진행(%) · 실패 문구 · 다시 하기. 결과 화면에서는 보관 칸과 "작품에 쓰기"가 같은 것을 본다.
 *  save는 올린(또는 이미 있던) 사본을 돌려준다 — 실패하면 null (이유는 error) */
export type OutputSaver = { pct: number | null; error: string | null; save: () => Promise<SavedOutput | null> };
export function useSaveOutput(jobId: string, blob: Blob | null, name: string, onChanged?: () => void): OutputSaver {
  const t = useT(); const router = useRouter(); const changed = onChanged ?? router.refresh; const { toast } = useToast();
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const save = async (): Promise<SavedOutput | null> => {
    if (!blob || busy.current) return null;
    busy.current = true; setError(null); setPct(0);
    try {
      const form = new FormData(); form.append('file', new File([blob], name, { type: blob.type }));
      const r = await rpcUpload<SaveResult>('media-outputs', 'saveOutput', [jobId, form], (f) => setPct(Math.round(f * 100)));
      if ('error' in r) { setError(t(r.error, r.params)); return null; }
      toast({ title: t('Saved to your account'), tone: 'success' }); changed();
      return r.output;
    } catch (e) { setError(t((e as Error).message)); return null; }
    finally { busy.current = false; setPct(null); }
  };
  return { pct, error, save };
}

/** 작품에 넣은 결과를 지울 때 덧붙이는 말: 작품의 사진은 복사본이라 그대로다 (작품에서 빼기는 그 작품의 사진·3D 탭에서). 안 쓰였으면 빈 글 */
export const usedNote = (t: T, s: SavedOutput | null | undefined) => (s && s.usedIn > 0
  ? t('It’s used in {works}. They keep their own copy, so they don’t change. To take it off a work, remove it in that work’s Showcase tab.', { works: t.plural(s.usedIn, 'work') }) : '');
const deleteSavedText = (t: T, s: SavedOutput) => [t('The saved copy is removed now. A file on this device stays where it is.'), usedNote(t, s)].filter(Boolean).join(' ');

export function SaveToAccount({ jobId, blob, name, saved, space, onChanged, saver }: Props) {
  const t = useT(); const router = useRouter(); const changed = onChanged ?? router.refresh; const { toast } = useToast(); const confirm = useConfirm();
  const own = useSaveOutput(jobId, blob, name, onChanged);
  const { pct, error, save } = saver ?? own;
  const [deleting, setDeleting] = useState(false);

  const drop = async () => {
    if (!saved || deleting) return;
    if (!(await confirm({ title: t('Delete the copy in your account?'), description: deleteSavedText(t, saved), confirmLabel: t('Delete'), cancelLabel: t('Keep it') }))) return;
    setDeleting(true);
    try {
      const r = await deleteOutput(saved.id);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
      toast({ title: t('Deleted from your account'), tone: 'success' }); changed();
    } finally { setDeleting(false); }
  };

  return (
    <section className="lf-mpanel lf-mout" aria-labelledby={`mout-${jobId}`} data-testid="output-storage">
      <h2 id={`mout-${jobId}`} className="lf-mpanel__title">{t('Where it’s kept')}</h2>
      <ul className="lf-mout__where">
        <li><HardDrive size={16} aria-hidden /><span>{blob ? t('On this device') : t('Not on this device')}</span></li>
        <li data-testid="output-where"><Cloud size={16} aria-hidden /><span>{saved ? savedLine(t, saved) : t('Not saved to your account')}</span></li>
        {saved && saved.usedIn > 0 && <li data-testid="output-used"><Images size={16} aria-hidden /><span>{t('Used in {works}', { works: t.plural(saved.usedIn, 'work') })}</span></li>}
      </ul>
      {pct !== null && !saver ? (
        <div className="lf-stack" style={{ gap: 6 }} role="status">
          <span className="lf-caption">{t('Saving to your account… {pct}%', { pct })}</span>
          <Progress value={pct} label={t('Saving to your account')} />
        </div>
      ) : error && !saver ? (
        <Alert tone="danger" title={error}>
          <Button size="sm" variant="secondary" leadingIcon={<RefreshCw size={14} />} onClick={save} disabled={!blob} data-testid="output-retry">{t('Try again')}</Button>
        </Alert>
      ) : null}
      <div className="lf-row lf-row--wrap">
        {!saved && blob && pct === null && !error && !saver && <Button variant="secondary" leadingIcon={<CloudUpload size={16} />} onClick={save} data-testid="output-save">{t('Save to my account')}</Button>}
        {saved && <Button variant="ghost" leadingIcon={<Trash2 size={16} />} loading={deleting} onClick={drop} data-testid="output-delete">{t('Delete from my account')}</Button>}
      </div>
      {!saved && !blob && <p className="lf-caption">{t('Make it again on this device to save a copy to your account.')}</p>}
      <p className="lf-caption" data-testid="output-space">
        {saved ? t('Only you can download it, from any device. There’s no public link.') : t('Saving is optional. Saved copies are kept for {n} days and only you can download them.', { n: space.keepDays })}
        {' '}{spaceLine(t, space)}
      </p>
    </section>
  );
}
