// 첨부: 고르는 칸(보내기 전)과 받은 것 보기(상세)
import { FileVideo, Image as ImageIcon, Paperclip, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { FEEDBACK_ACCEPT, FEEDBACK_LIMITS as L } from '@api/lib/user-feedback-config';

const MB = 1024 * 1024;
export const fileSize = (n: number) => (n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const isVideo = (f: { type: string; name: string }) => f.type.startsWith('video/') || /\.(mov|m4v|mp4|webm)$/i.test(f.name);

export function FilePicker({ files, onChange, label, disabled, extra }: { files: File[]; onChange: (f: File[]) => void; label: string; disabled?: boolean; /** 첨부 단추 옆에 놓는 단추 */ extra?: ReactNode }) {
  const t = useT(); const input = useRef<HTMLInputElement>(null); const [error, setError] = useState('');
  const add = (list: File[]) => {
    const ok = list.filter((f) => f.size <= (isVideo(f) ? L.videoMaxBytes : L.imageMaxBytes));
    let total = files.reduce((n, f) => n + f.size, 0);
    const fit = ok.filter((f) => (total + f.size <= L.sendMaxBytes ? ((total += f.size), true) : false));
    setError(ok.length < list.length ? t('Images can be up to 20 MB and videos up to 100 MB.') : fit.length < ok.length ? t('Attachments can add up to 100 MB at a time.') : files.length + fit.length > L.filesPerSend ? t('You can attach up to 5 files at a time.') : '');
    onChange([...files, ...fit].slice(0, L.filesPerSend));
  };
  return (
    <div className="lf-stack" style={{ gap: 8 }}>
      <input ref={input} type="file" accept={FEEDBACK_ACCEPT} multiple hidden data-testid="feedback-files" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {files.length > 0 && (
        <ul className="lf-fbk-picked">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              {isVideo(f) ? <FileVideo size={16} aria-hidden /> : <ImageIcon size={16} aria-hidden />}
              <span className="lf-clamp1 lf-grow">{f.name}</span><span className="lf-caption lf-nowrap">{fileSize(f.size)}</span>
              <IconButton size="sm" variant="ghost" icon={<X size={14} />} aria-label={t('Remove {name}', { name: f.name })} disabled={disabled} onClick={() => { setError(''); onChange(files.filter((_, n) => n !== i)); }} />
            </li>
          ))}
        </ul>
      )}
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><Button variant="secondary" size="sm" leadingIcon={<Paperclip size={14} />} disabled={disabled || files.length >= L.filesPerSend} onClick={() => input.current?.click()}>{label}</Button>{extra}</div>
      {error && <p className="lf-fbk-error" role="alert">{error}</p>}
    </div>
  );
}

export type Attached = { id: string; name: string; mime: string; size: number; url: string };
export function AttachedFiles({ files }: { files: Attached[] }) {
  const t = useT();
  if (!files.length) return null;
  return (
    <ul className="lf-fbk-files">
      {files.map((f) => (
        <li key={f.id}>
          {f.mime.startsWith('video/')
            ? <video src={f.url} controls preload="metadata" aria-label={f.name} />
            : <a href={f.url} target="_blank" rel="noreferrer" aria-label={t('Open {name}', { name: f.name })}><img src={f.url} alt={f.name} loading="lazy" /></a>}
          <a href={f.url} target="_blank" rel="noreferrer" className="lf-caption lf-clamp1">{f.name} · {fileSize(f.size)}</a>
        </li>
      ))}
    </ul>
  );
}
