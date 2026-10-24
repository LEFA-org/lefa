'use client';
import { useRef, useState } from 'react';

export type AssetPurpose =
  | 'avatar' | 'cover' | 'gallery' | 'build_log' | 'editorial' | 'rights_evidence' | 'attachment'
  | 'instructions' | 'model' | 'build_evidence' | 'build_review' | 'build_issue' | 'kit_qc' | 'kit_support';

const IMAGES = ['image/jpeg', 'image/png', 'image/webp'];
const ACCEPT: Record<AssetPurpose, string[]> = {
  avatar: IMAGES,
  cover: IMAGES,
  gallery: IMAGES,
  build_log: IMAGES,
  editorial: IMAGES,
  build_evidence: IMAGES,
  build_review: IMAGES,
  build_issue: IMAGES,
  kit_qc: IMAGES,
  kit_support: IMAGES,
  rights_evidence: [...IMAGES, 'application/pdf'],
  attachment: ['application/pdf'],
  instructions: ['application/pdf', ...IMAGES],
  model: ['application/x-ldraw', 'application/x-bricklink-studio'],
};
/** Browsers report no MIME type for LDraw / Studio files, so infer it from the extension. */
const BY_EXT: Record<string, string> = {
  ldr: 'application/x-ldraw', mpd: 'application/x-ldraw', io: 'application/x-bricklink-studio',
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
};
const mimeOf = (f: File) => f.type || BY_EXT[f.name.split('.').pop()?.toLowerCase() ?? ''] || '';
const acceptAttr = (purpose: AssetPurpose) =>
  [...ACCEPT[purpose], ...Object.entries(BY_EXT).filter(([, m]) => ACCEPT[purpose].includes(m)).map(([e]) => `.${e}`)].join(',');

export interface UploadedAsset { id: string; filename: string; mime: string; byteSize: number; contentHash: string; visibility: string; pageCount?: number | null }

/**
 * Presign → signed PUT upload. The server re-validates everything (MIME sniffing, size, extension,
 * metadata stripping); the client-side checks only give faster feedback.
 */
export function UploadWidget({ purpose, visibility = 'private', apiBase = '', label = '파일 선택', onUploaded }: {
  purpose: AssetPurpose; visibility?: 'private' | 'public'; apiBase?: string; label?: string;
  onUploaded?: (asset: UploadedAsset) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'done' | 'error'; msg?: string }>({ kind: 'idle' });

  async function upload(file: File) {
    const mime = mimeOf(file);
    if (!ACCEPT[purpose].includes(mime)) {
      setState({ kind: 'error', msg: `허용 형식: ${acceptAttr(purpose).split(',').filter((a) => a.startsWith('.')).join(', ')}` });
      return;
    }
    setState({ kind: 'busy', msg: `${file.name} 업로드 중…` });
    try {
      const pre = await fetch(`${apiBase}/api/v1/assets/presign`, {
        method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ filename: file.name, mime, byteSize: file.size, purpose, visibility }),
      });
      const preBody = await pre.json();
      if (!pre.ok) throw new Error(preBody.error?.message ?? '업로드를 시작할 수 없습니다.');
      const put = await fetch(`${apiBase}${preBody.upload.url}`, {
        method: 'PUT', credentials: 'include', headers: preBody.upload.headers, body: file,
      });
      const asset = await put.json();
      if (!put.ok) throw new Error(asset.error?.message ?? '업로드에 실패했습니다.');
      setState({ kind: 'done', msg: `${file.name} 업로드 완료` });
      onUploaded?.({ id: asset.id, filename: asset.filename, mime: asset.mime, byteSize: asset.byteSize, contentHash: asset.contentHash, visibility: asset.visibility, pageCount: asset.pageCount });
    } catch (e) {
      setState({ kind: 'error', msg: (e as Error).message });
    }
  }

  return (
    <div className="lefa-upload" data-drag={drag}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void upload(f); }}>
      <input ref={input} type="file" hidden accept={acceptAttr(purpose)}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
      <p className="lefa-muted">파일을 끌어다 놓거나</p>
      <button type="button" className="lefa-btn lefa-btn--secondary" onClick={() => input.current?.click()} disabled={state.kind === 'busy'}>{label}</button>
      {state.msg && (
        <p className="lefa-upload__status" role={state.kind === 'error' ? 'alert' : 'status'}
          style={{ color: state.kind === 'error' ? 'var(--lefa-danger)' : state.kind === 'done' ? 'var(--lefa-success)' : undefined }}>
          {state.msg}
        </p>
      )}
    </div>
  );
}
