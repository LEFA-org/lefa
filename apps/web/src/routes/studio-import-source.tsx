import { Folder, FolderUp, Image as ImageIcon, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { addImportFiles, createImport, startFetch } from '@/actions/imports';
import { SelectionBar, StepHead, plural, uploadArchive } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Dropzone, IconButton, Tag, UploadItem } from '@/ui';
import type { load } from '@api/loaders/studio-import-source';

export const clientLoader = apiClientLoader<typeof load>('studio-import-source');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Upload');

const HOWTO = ['Open Instagram → Settings → Accounts Center.', 'Your information and permissions → Download your information.', 'Choose “Some of your information” → Content (posts).', 'Format: JSON · Media quality: High · Date range: All time.', 'When the email arrives, download the ZIP and upload it here.'];
const MEDIA = /\.(jpe?g|png|webp|gif|mp4|webm)$/i;
const isZip = (f: File) => /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed';

type Up = { key: string; name: string; size: number; kind: 'zip' | 'folder' | 'photos'; count: number; status: 'waiting' | 'uploading' | 'done' | 'error'; progress: number; error?: string; files: File[]; paths: string[] };

// IMP-04 올리기 — Instagram 압축 하나, 또는 사진 · 폴더 · 압축 여러 개. 작업은 첫 파일을 올릴 때 만든다
export default function ImportSource() {
  const { provider, job, target } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const [jobId, setJobId] = useState<string | null>(job?.id ?? null);
  const [ups, setUps] = useState<Up[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const folderInput = useRef<HTMLInputElement>(null);
  const ig = provider === 'instagram';
  const patch = (key: string, p: Partial<Up>) => setUps((l) => l.map((u) => (u.key === key ? { ...u, ...p } : u)));

  async function ensureJob(title: string): Promise<string | null> {
    if (jobId) return jobId;
    const r = await createImport(provider, title, target?.id ?? null);
    if (!r?.id) { setError(r?.error ?? 'Couldn’t start the import.'); return null; }
    setJobId(r.id); return r.id;
  }

  async function run(u: Up, id: string) {
    patch(u.key, { status: 'uploading', progress: 0, error: undefined });
    try {
      if (u.kind === 'zip') await uploadArchive(id, u.files[0]!, (p) => patch(u.key, { progress: p }));
      else {
        for (let i = 0; i < u.files.length; i += 8) {
          const fd = new FormData();
          u.files.slice(i, i + 8).forEach((f, k) => { fd.append('files', f); fd.append('paths', u.paths[i + k] ?? f.name); });
          const r = await addImportFiles(id, fd);
          if (r?.error) throw new Error(r.error);
          if (r?.skipped?.length) setSkipped((s) => [...s, ...r.skipped!]);
          patch(u.key, { progress: Math.round((Math.min(i + 8, u.files.length) / u.files.length) * 100) });
        }
      }
      patch(u.key, { status: 'done', progress: 100 });
    } catch (e) { patch(u.key, { status: 'error', error: (e as Error).message }); }
  }

  async function addFiles(files: File[]) {
    setError(null);
    const zips = files.filter(isZip);
    if (ig) {
      const z = zips[0];
      if (!z) { setError('Choose the ZIP file Instagram sent you.'); return; }
      const u: Up = { key: crypto.randomUUID(), name: z.name, size: z.size, kind: 'zip', count: 1, status: 'waiting', progress: 0, files: [z], paths: [z.name] };
      setUps([u]);
      const id = await ensureJob(z.name.replace(/\.zip$/i, '')); if (!id) return;
      await run(u, id);
      return;
    }
    const media = files.filter((f) => MEDIA.test(f.name));
    const other = files.filter((f) => !isZip(f) && !MEDIA.test(f.name));
    if (other.length) setSkipped((s) => [...s, ...other.map((f) => `${f.name} isn’t a photo, video or ZIP.`)]);
    // 폴더째 고른 사진은 맨 위 폴더별로 한 줄
    const byFolder = new Map<string, File[]>();
    for (const f of media) { const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || ''; const top = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : ''; byFolder.set(top, [...(byFolder.get(top) ?? []), f]); }
    const next: Up[] = [
      ...zips.map((z): Up => ({ key: crypto.randomUUID(), name: z.name, size: z.size, kind: 'zip', count: 1, status: 'waiting', progress: 0, files: [z], paths: [z.name] })),
      ...[...byFolder].map(([folder, fs]): Up => ({ key: crypto.randomUUID(), name: folder ? folder.split('/').pop()! : plural(fs.length, 'photo'), size: fs.reduce((n, f) => n + f.size, 0), kind: folder ? 'folder' : 'photos', count: fs.length, status: 'waiting', progress: 0, files: fs, paths: fs.map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name) })),
    ];
    if (!next.length) return;
    setUps((l) => [...l, ...next]);
    const id = await ensureJob(next[0]!.kind === 'zip' ? next[0]!.name.replace(/\.zip$/i, '') : next[0]!.kind === 'folder' ? next[0]!.name : 'Local files'); if (!id) return;
    for (const u of next) await run(u, id);
  }

  async function finish() {
    if (!jobId) return;
    setBusy(true);
    const r = await startFetch(jobId);
    if (r?.error) { setError(r.error); setBusy(false); return; }
    router.push(`/studio/import/${jobId}`);
  }

  const uploading = ups.some((u) => u.status === 'uploading' || u.status === 'waiting');
  const done = ups.filter((u) => u.status === 'done');
  const photos = done.reduce((n, u) => n + (u.kind === 'zip' ? 0 : u.count), 0);
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <StepHead step={0} title={ig ? 'Upload your Instagram archive' : 'Upload your photos'}
        sub={ig ? 'We read your posts, captions and photos from the archive. Nothing is posted automatically.' : 'Add photos, whole folders or ZIP files. Each folder becomes a suggested project.'} />
      {target && <Alert tone="info" title={`Adding to “${target.title}”`} />}
      {error && <Alert tone="danger" title={error} />}
      <div className={ig ? 'lf-im-cols' : 'lf-stack'} style={{ gap: 16 }}>
        <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
          <Dropzone multiple={!ig} accept={ig ? '.zip,application/zip' : 'image/*,video/mp4,video/webm,.zip'} disabled={ig && uploading}
            title={ig ? 'Drop your ZIP here, or browse files' : 'Drop photos, folders or ZIP files'}
            hint={ig ? 'instagram-…zip · JSON format · up to 4 GB' : 'JPEG · PNG · WebP · GIF · MP4 · up to 100 MB each'} onFiles={(f) => void addFiles(f)}
            onReject={(fs, why) => setSkipped((s) => [...s, ...fs.map((f) => why === 'size' ? `${f.name} is too large.` : `${f.name} isn’t ${ig ? 'a ZIP file' : 'a photo, video or ZIP'}.`)])} />
          {!ig && (
            <div className="lf-row" style={{ gap: 8 }}>
              <Button size="sm" variant="secondary" leadingIcon={<FolderUp size={14} />} onClick={() => folderInput.current?.click()}>Choose a folder</Button>
              <input ref={folderInput} type="file" hidden multiple {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { const fs = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void addFiles(fs); }} />
            </div>
          )}
          {ig ? ups.map((u) => (
            <UploadItem key={u.key} name={u.name} size={u.size} progress={u.progress} status={u.status === 'waiting' ? 'uploading' : u.status} error={u.error}
              onRetry={u.status === 'error' && jobId ? () => void run(u, jobId) : undefined} />
          )) : ups.length > 0 && (
            <section className="lf-panel lf-im-list" aria-label="Files">
              <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2" style={{ fontSize: 15 }}>{plural(ups.filter((u) => u.kind === 'folder').length, 'folder')} · {plural(ups.reduce((n, u) => n + (u.kind === 'zip' ? 0 : u.count), 0), 'photo')}{ups.some((u) => u.kind === 'zip') ? ` · ${plural(ups.filter((u) => u.kind === 'zip').length, 'ZIP')}` : ''}</h2></div>
              <ul>{ups.map((u) => (
                <li key={u.key} className="lf-im-job">
                  <span className="lf-im-iconbox" aria-hidden>{u.kind === 'folder' ? <Folder size={16} /> : u.kind === 'zip' ? <FolderUp size={16} /> : <ImageIcon size={16} />}</span>
                  <span className="lf-im-job__main"><b className="lf-clamp1">{u.name}</b><span className="lf-caption">{u.kind === 'zip' ? 'ZIP · read after you continue' : plural(u.count, 'photo')}{u.error ? ` · ${u.error}` : ''}</span></span>
                  {u.status === 'done' ? <Tag color="success" dot>Uploaded</Tag> : u.status === 'error' ? <Button size="sm" variant="secondary" onClick={() => jobId && void run(u, jobId)}>Retry</Button> : <Tag color="info" dot>{u.progress}%</Tag>}
                  {u.status === 'error' && <IconButton size="sm" variant="ghost" icon={<X size={14} />} aria-label={`Remove ${u.name} from the list`} onClick={() => setUps((l) => l.filter((x) => x.key !== u.key))} />}
                </li>
              ))}</ul>
            </section>
          )}
          {ig && <Alert tone="info" title="Choose JSON when you download">An HTML archive can’t be read. If you already have one, download your information again and pick JSON.</Alert>}
          {skipped.length > 0 && <Alert tone="warning" title={`${plural(skipped.length, 'file')} skipped`}>{skipped.slice(0, 4).join(' · ') + (skipped.length > 4 ? ` · and ${skipped.length - 4} more` : '')}</Alert>}
        </div>
        {ig && (
          <aside className="lf-panel lf-stack lf-im-howto" style={{ gap: 12 }}>
            <h2 className="lf-h2" style={{ fontSize: 15 }}>How to download your Instagram data</h2>
            <ol className="lf-im-steps">{HOWTO.map((s) => <li key={s} className="lf-caption">{s}</li>)}</ol>
            <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>Instagram may take a few hours to prepare your file.</p>
          </aside>
        )}
      </div>
      <SelectionBar left={uploading ? 'Uploading… keep this tab open' : done.length ? (ig ? 'Archive uploaded' : `${plural(photos, 'photo')} uploaded`) : 'Nothing uploaded yet'}
        back={<LinkButton href={target ? `/studio/import/new?project=${target.id}` : '/studio/import/new'} variant="ghost">Back</LinkButton>}
        next={<Button variant="primary" disabled={!done.length || uploading} loading={busy} onClick={() => void finish()}>Continue</Button>} />
    </div>
  );
}
