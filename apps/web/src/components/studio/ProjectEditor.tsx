'use client';
import { Camera, Star, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Button, Field, IconButton, Input, Tooltip, useToast } from 'ultima-ds';
import { addProjectPhotos, removeProjectPhoto, setCover, uploadModel, type ActionState } from '@/app/studio/actions';
import type { MediaRef } from '@/lib/view';

export function PhotoManager({ projectId, media, coverId }: { projectId: string; media: MediaRef[]; coverId: string | null }) {
  const input = useRef<HTMLInputElement>(null); const [pending, start] = useTransition();
  const { toast } = useToast(); const router = useRouter();
  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    const f = new FormData(); for (const x of files) f.append('photos', x);
    start(async () => { const r = await addProjectPhotos(projectId, f); if (r?.error) toast({ title: r.error, tone: 'danger' }); else toast({ title: r?.message ?? 'Added', tone: 'success' }); router.refresh(); if (input.current) input.current.value = ''; });
  };
  return (
    <div className="lf-stack">
      <div className="lf-photo-grid">
        {media.map((m) => (
          <figure key={m.id} className="lf-thumb lf-photo">
            <img src={m.url} alt="" />
            {m.id === coverId && <span className="lf-pill" style={{ left: 8, top: 8 }}>Cover</span>}
            <div className="lf-photo__tools">
              {m.id !== coverId && <Tooltip content="Make cover"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Star size={14} />} aria-label="Make cover" onClick={() => start(async () => { await setCover(projectId, m.id); router.refresh(); })} /></Tooltip>}
              <Tooltip content="Remove"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Trash2 size={14} />} aria-label="Remove photo" onClick={() => start(async () => { await removeProjectPhoto(projectId, m.id); router.refresh(); })} /></Tooltip>
            </div>
          </figure>
        ))}
        <button type="button" className="lf-photo lf-photo--add" onClick={() => input.current?.click()} disabled={pending}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
          <Upload size={20} /><span>{pending ? 'Uploading…' : 'Add photos'}</span><span className="lf-caption">JPEG, PNG, WebP · up to 20 MB</span>
        </button>
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => upload(e.target.files)} />
    </div>
  );
}

export function ModelUpload({ projectId, first }: { projectId: string; first: boolean }) {
  const [state, action, pending] = useActionState((s: ActionState, f: FormData) => uploadModel(projectId, s, f), undefined);
  const [name, setName] = useState('');
  const { toast } = useToast(); const router = useRouter(); const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) { toast({ title: state.message ?? 'Uploaded', tone: 'success' }); form.current?.reset(); setName(''); router.refresh(); } }, [state, toast, router]);
  return (
    <form ref={form} action={action} className="lf-panel lf-stack">
      {state?.error && <Alert tone="danger" title={state.error} />}
      <label className="lf-model-drop">
        <Upload size={20} />
        <span style={{ fontWeight: 500 }}>{name || (first ? 'Upload your model' : 'Upload a new version')}</span>
        <span className="lf-caption">Studio (.io), LDraw (.ldr, .mpd) or Litor (.litor) · up to 64 MB</span>
        <input type="file" name="model" accept=".io,.ldr,.mpd,.litor" required className="lf-visually-hidden" onChange={(e) => setName(e.target.files?.[0]?.name ?? '')} />
      </label>
      {!first && <Field label="What changed?" optional><Input name="label" placeholder="Longer legs, new cockpit" maxLength={120} /></Field>}
      <div className="lf-row lf-row--between">
        {!first ? <label className="lf-check"><input type="checkbox" name="makeCurrent" value="on" defaultChecked /> Make it the current version when ready</label> : <span />}
        <Button type="submit" variant="primary" loading={pending} disabled={!name}>Upload</Button>
      </div>
    </form>
  );
}

/** 3D 무대에서 지금 화면을 표지/사진으로 — ModelStage의 onSnapshot에 넘긴다 */
export function SnapshotHint() {
  return <p className="lf-caption"><Camera size={12} style={{ verticalAlign: -1 }} /> Tip: open the 3D tab on your project page and use <b>Save view</b> to make a render your cover.</p>;
}
