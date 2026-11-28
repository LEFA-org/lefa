import { CloudUpload, FileText, ImagePlus, Plus, Star, Trash2, Upload } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Button, Field, IconButton, Input, Tooltip, useToast } from 'ultima-ds';
import { addProjectPhotos, removeInstructions, removeProjectPhoto, setCover, uploadInstructions, uploadModel, type ActionState } from '@/actions/studio';
import type { MediaRef } from '@api/lib/view';
import { bytes } from './Bits';

type Result = ActionState | undefined | void;

function useAct() {
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter();
  const run = (fn: () => Promise<Result>, ok?: string) => start(async () => {
    const r = await fn();
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message || ok) toast({ title: r?.message ?? ok!, tone: 'success' });
    router.refresh();
  });
  return [pending, run] as const;
}

/** 표지(크게) + 갤러리 줄 — 사진을 올리고, 표지로 정하고, 지운다 */
export function CoverGallery({ projectId, media, coverId }: { projectId: string; media: MediaRef[]; coverId: string | null }) {
  const input = useRef<HTMLInputElement>(null); const replace = useRef<HTMLInputElement>(null);
  const [pending, run] = useAct();
  const cover = media.find((m) => m.id === coverId) ?? null;
  const upload = (files: FileList | null, asCover = false) => {
    if (!files?.length) return;
    const f = new FormData(); for (const x of files) f.append('photos', x);
    if (asCover) f.set('cover', 'on');
    run(() => addProjectPhotos(projectId, f));
    if (input.current) input.current.value = ''; if (replace.current) replace.current.value = '';
  };
  return (
    <div className="lf-se__media">
      <div className="lf-stack" style={{ gap: 6 }}>
        <span className="lf-se__label">Cover</span>
        <div className="lf-thumb lf-se__cover">{cover ? <img src={cover.url} alt="Cover" /> : <span className="lf-caption">No cover yet</span>}</div>
        <div><Button size="sm" variant="secondary" leadingIcon={<ImagePlus size={14} />} loading={pending} onClick={() => replace.current?.click()}>{cover ? 'Replace cover' : 'Add cover'}</Button></div>
        <input ref={replace} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => upload(e.target.files, true)} />
      </div>
      <div className="lf-stack" style={{ gap: 6, minWidth: 0 }}>
        <span className="lf-se__label">Gallery · {media.length}</span>
        <div className="lf-se__strip">
          {media.map((m) => (
            <figure key={m.id} className="lf-thumb lf-se__shot">
              <img src={m.url} alt="" />
              {m.id === coverId && <span className="lf-pill" style={{ left: 6, top: 6 }}>Cover</span>}
              <div className="lf-photo__tools">
                {m.id !== coverId && <Tooltip content="Make cover"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Star size={14} />} aria-label="Make cover" onClick={() => run(() => setCover(projectId, m.id))} /></Tooltip>}
                <Tooltip content="Remove"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Trash2 size={14} />} aria-label="Remove photo" onClick={() => run(() => removeProjectPhoto(projectId, m.id), 'Photo removed')} /></Tooltip>
              </div>
            </figure>
          ))}
          <button type="button" className="lf-se__shot lf-se__add" onClick={() => input.current?.click()} disabled={pending}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
            <Plus size={16} /><span>{pending ? 'Uploading…' : 'Add'}</span>
          </button>
        </div>
        <span className="lf-caption">JPEG, PNG, WebP · up to 20 MB each. Drop files on Add.</span>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => upload(e.target.files)} />
      </div>
    </div>
  );
}

/** 설명서 PDF 하나 */
export function InstructionsField({ projectId, pdf }: { projectId: string; pdf: { url: string; bytes: number } | null }) {
  const input = useRef<HTMLInputElement>(null); const [pending, run] = useAct();
  return (
    <div className="lf-se__pdf">
      <span className="lf-iconbox"><FileText size={18} /></span>
      <div className="lf-grow" style={{ minWidth: 0 }}>
        <div className="lf-se__rowtitle">Instructions PDF</div>
        <div className="lf-caption">{pdf ? <><a href={pdf.url} target="_blank" rel="noreferrer" className="lf-link">instructions.pdf</a> · {bytes(pdf.bytes)}</> : 'Optional · shown on the Instructions tab · up to 50 MB'}</div>
      </div>
      {pdf && <Button size="sm" variant="ghost" onClick={() => run(() => removeInstructions(projectId))}>Remove</Button>}
      <Button size="sm" variant="secondary" leadingIcon={<Upload size={14} />} loading={pending} onClick={() => input.current?.click()}>{pdf ? 'Replace PDF' : 'Add PDF'}</Button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const d = new FormData(); d.append('pdf', f); run(() => uploadInstructions(projectId, d)); e.target.value = ''; }} />
    </div>
  );
}

/** 새 버전 올리기 — 점선 상자 (끌어다 놓기도) */
export function ModelUpload({ projectId, first, compact }: { projectId: string; first: boolean; compact?: boolean }) {
  const [state, action, pending] = useActionState((s: ActionState, f: FormData) => uploadModel(projectId, s, f), undefined);
  const [name, setName] = useState('');
  const { toast } = useToast(); const router = useRouter(); const form = useRef<HTMLFormElement>(null); const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state?.ok) { toast({ title: state.message ?? 'Uploaded', tone: 'success' }); form.current?.reset(); setName(''); router.refresh(); } }, [state, toast, router]);
  return (
    <form ref={form} action={action} className="lf-stack" style={{ gap: 12 }} id="upload">
      {state?.error && <Alert tone="danger" title={state.error} />}
      <label className="lf-model-drop" data-compact={compact || undefined}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f && file.current) { const dt = new DataTransfer(); dt.items.add(f); file.current.files = dt.files; setName(f.name); } }}>
        <span className="lf-iconbox"><CloudUpload size={18} /></span>
        <span style={{ fontWeight: 500 }}>{name || (first ? 'Upload your model' : 'Upload a new version')}</span>
        <span className="lf-caption">Studio (.io), LDraw (.ldr, .mpd) or Litor (.litor) · up to 64 MB · old versions are kept</span>
        <input ref={file} type="file" name="model" accept=".io,.ldr,.mpd,.litor" required className="lf-visually-hidden" onChange={(e) => setName(e.target.files?.[0]?.name ?? '')} />
      </label>
      {name && <>
        {!first && <Field label="What changed?" optional><Input name="label" placeholder="Longer legs, new cockpit" maxLength={120} /></Field>}
        <div className="lf-row lf-row--between lf-row--wrap">
          {!first ? <label className="lf-check"><input type="checkbox" name="makeCurrent" value="on" defaultChecked /> Make it the current version when ready</label> : <span />}
          <Button type="submit" variant="primary" loading={pending}>Upload</Button>
        </div>
      </>}
    </form>
  );
}
