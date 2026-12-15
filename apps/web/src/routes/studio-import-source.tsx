import { Folder, FolderUp, Image as ImageIcon, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { addImportFiles, createImport, startFetch } from '@/actions/imports';
import { LineList, SelectionBar, StepHead, uploadArchive } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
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
  const router = useRouter(); const t = useT();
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
    if (!r?.id) { setError(r?.error ? t(r.error) : t('Couldn’t start the import.')); return null; }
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
    } catch (e) { patch(u.key, { status: 'error', error: t((e as Error).message) }); }
  }

  async function addFiles(files: File[]) {
    setError(null);
    const zips = files.filter(isZip);
    if (ig) {
      const z = zips[0];
      if (!z) { setError(t('Choose the ZIP file Instagram sent you.')); return; }
      const u: Up = { key: crypto.randomUUID(), name: z.name, size: z.size, kind: 'zip', count: 1, status: 'waiting', progress: 0, files: [z], paths: [z.name] };
      setUps([u]);
      const id = await ensureJob(z.name.replace(/\.zip$/i, '')); if (!id) return;
      await run(u, id);
      return;
    }
    const media = files.filter((f) => MEDIA.test(f.name));
    const other = files.filter((f) => !isZip(f) && !MEDIA.test(f.name));
    if (other.length) setSkipped((s) => [...s, ...other.map((f) => t('{name} isn’t a photo, video or ZIP.', { name: f.name }))]);
    // 폴더째 고른 사진은 맨 위 폴더별로 한 줄
    const byFolder = new Map<string, File[]>();
    for (const f of media) { const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || ''; const top = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : ''; byFolder.set(top, [...(byFolder.get(top) ?? []), f]); }
    const next: Up[] = [
      ...zips.map((z): Up => ({ key: crypto.randomUUID(), name: z.name, size: z.size, kind: 'zip', count: 1, status: 'waiting', progress: 0, files: [z], paths: [z.name] })),
      ...[...byFolder].map(([folder, fs]): Up => ({ key: crypto.randomUUID(), name: folder ? folder.split('/').pop()! : t.plural(fs.length, 'photo'), size: fs.reduce((n, f) => n + f.size, 0), kind: folder ? 'folder' : 'photos', count: fs.length, status: 'waiting', progress: 0, files: fs, paths: fs.map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name) })),
    ];
    if (!next.length) return;
    setUps((l) => [...l, ...next]);
    const id = await ensureJob(next[0]!.kind === 'zip' ? next[0]!.name.replace(/\.zip$/i, '') : next[0]!.kind === 'folder' ? next[0]!.name : t('Local files')); if (!id) return;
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
      <StepHead step={0} title={ig ? t('Upload your Instagram archive') : t('Upload your photos')}
        sub={ig ? t('We read your posts, captions and photos from the archive. Nothing is posted automatically.') : t('Add photos, whole folders or ZIP files. We suggest one work per folder.')} />
      {target && <Alert tone="info" title={t('Adding to “{title}”', { title: target.title })} />}
      {error && <Alert tone="danger" title={error} />}
      <div className={ig ? 'lf-im-cols' : 'lf-stack'} style={{ gap: 16 }}>
        <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
          <Dropzone multiple={!ig} accept={ig ? '.zip,application/zip' : 'image/*,video/mp4,video/webm,.zip'} disabled={ig && uploading}
            title={ig ? t('Drop your ZIP here, or browse files') : t('Drop photos, folders or ZIP files')}
            hint={ig ? t('instagram-…zip · JSON format · up to 4 GB') : t('JPEG · PNG · WebP · GIF · MP4 · up to 100 MB each')} onFiles={(f) => void addFiles(f)}
            onReject={(fs, why) => setSkipped((s) => [...s, ...fs.map((f) => why === 'size' ? (ig ? t('{name} is over 4 GB, the largest Instagram ZIP we can take. Download your information again with a shorter date range, and leave out messages.', { name: f.name }) : t('{name} is over 100 MB. Each photo or video can be up to 100 MB.', { name: f.name })) : ig ? t('{name} isn’t a ZIP file. Upload the .zip Instagram sent you, without unpacking it.', { name: f.name }) : t('{name} isn’t a photo, video or ZIP. We take JPEG, PNG, WebP, GIF, MP4, WebM and ZIP.', { name: f.name }))])} />
          {!ig && (
            <div className="lf-row" style={{ gap: 8 }}>
              <Button size="sm" variant="secondary" leadingIcon={<FolderUp size={14} />} onClick={() => folderInput.current?.click()}>{t('Choose a folder')}</Button>
              <input ref={folderInput} type="file" hidden multiple {...{ webkitdirectory: '', directory: '' }} onChange={(e) => { const fs = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; void addFiles(fs); }} />
            </div>
          )}
          {ig ? ups.map((u) => (
            <UploadItem key={u.key} name={u.name} size={u.size} progress={u.progress} status={u.status === 'waiting' ? 'uploading' : u.status} error={u.error}
              onRetry={u.status === 'error' && jobId ? () => void run(u, jobId) : undefined} />
          )) : ups.length > 0 && (
            <section className="lf-panel lf-im-list" aria-label={t('Files')}>
              <div className="lf-row lf-row--between lf-im-list__head"><h2 className="lf-h2" style={{ fontSize: 15 }}>{t.plural(ups.filter((u) => u.kind === 'folder').length, 'folder')} · {t.plural(ups.reduce((n, u) => n + (u.kind === 'zip' ? 0 : u.count), 0), 'photo')}{ups.some((u) => u.kind === 'zip') ? ` · ${t.plural(ups.filter((u) => u.kind === 'zip').length, 'ZIP')}` : ''}</h2></div>
              <ul>{ups.map((u) => (
                <li key={u.key} className="lf-im-job">
                  <span className="lf-im-iconbox" aria-hidden>{u.kind === 'folder' ? <Folder size={16} /> : u.kind === 'zip' ? <FolderUp size={16} /> : <ImageIcon size={16} />}</span>
                  <span className="lf-im-job__main"><b className="lf-clamp1">{u.name}</b><span className="lf-caption">{u.kind === 'zip' ? t('ZIP · unpacked when you continue') : t.plural(u.count, 'photo')}{u.error ? ` · ${u.error}` : ''}</span></span>
                  {u.status === 'done' ? <Tag color="success" dot>{t('Uploaded')}</Tag> : u.status === 'error' ? <Button size="sm" variant="secondary" onClick={() => jobId && void run(u, jobId)}>{t('Retry')}</Button> : <Tag color="info" dot>{u.progress}%</Tag>}
                  {u.status === 'error' && <IconButton size="sm" variant="ghost" icon={<X size={14} />} aria-label={t('Remove {name} from the list', { name: u.name })} onClick={() => setUps((l) => l.filter((x) => x.key !== u.key))} />}
                </li>
              ))}</ul>
            </section>
          )}
          {ig && <Alert tone="info" title={t('Choose JSON when you download')}>{t('An HTML archive can’t be read. If you already have one, download your information again and pick JSON.')}</Alert>}
          {skipped.length > 0 && <Alert tone="warning" title={t('{files} skipped', { files: t.plural(skipped.length, 'file') })}><LineList lines={[...skipped.slice(0, 4), ...(skipped.length > 4 ? [t('and {n} more', { n: skipped.length - 4 })] : [])]} /></Alert>}
        </div>
        {ig && (
          <aside className="lf-panel lf-stack lf-im-howto" style={{ gap: 12 }}>
            <h2 className="lf-h2" style={{ fontSize: 15 }}>{t('How to download your Instagram data')}</h2>
            <ol className="lf-im-steps">{HOWTO.map((s) => <li key={s} className="lf-caption">{t(s)}</li>)}</ol>
            <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('Instagram may take a few hours to prepare your file.')}</p>
          </aside>
        )}
      </div>
      <SelectionBar left={uploading ? t('Uploading… keep this tab open') : done.length ? (ig ? t('Archive uploaded') : t('{photos} uploaded', { photos: t.plural(photos, 'photo') })) : t('Nothing uploaded yet')}
        back={<LinkButton href={target ? `/studio/import/new?project=${target.id}` : '/studio/import/new'} variant="ghost">{t('Back')}</LinkButton>}
        next={<Button variant="primary" disabled={!done.length || uploading} loading={busy} onClick={() => void finish()}>{t('Continue')}</Button>} />
    </div>
  );
}
