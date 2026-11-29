import { CloudUpload, FileText, ImagePlus, Plus, Star, Trash2, Upload } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Button, Dialog, Field, IconButton, Input, Tag, Tooltip, useToast } from 'ultima-ds';
import { addProjectPhotos, discardProjectChanges, publishProjectChanges, removeInstructions, removeProjectPhoto, setCover, uploadInstructions, uploadModel, type ActionState } from '@/actions/studio';
import type { MediaChanges } from '@api/lib/published-media';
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
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** 공개된 프로젝트에서 아직 공개 안 된 사진 · 표지 · 설명서 변경 — 공개하거나 버린다 (Litor에서 올린 것도 여기 모인다) */
export function UnpublishedChanges({ projectId, changes }: { projectId: string; changes: MediaChanges }) {
  const [pending, run] = useAct(); const [ask, setAsk] = useState(false);
  const added = changes.added.length; const removed = changes.removed.length;
  const tags: [string, 'success' | 'danger' | 'info'][] = [
    ...(added ? [[`+${plural(added, 'photo')}`, 'success'] as [string, 'success']] : []),
    ...(removed ? [[`${plural(removed, 'photo')} removed`, 'danger'] as [string, 'danger']] : []),
    ...(changes.cover ? [['New cover', 'info'] as [string, 'info']] : []),
    ...(changes.instructions ? [[changes.instructions === 'new' ? 'New instructions PDF' : 'Instructions PDF removed', 'info'] as [string, 'info']] : []),
  ];
  const lost = [added && `the ${plural(added, 'new photo')}`, changes.cover && 'the new cover', changes.instructions === 'new' && 'the new instructions PDF'].filter(Boolean).join(', ');
  return (
    <section className="lf-panel lf-stack lf-se__pending" aria-label="Unpublished changes">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }}>
        <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 240 }}>
          <h2 className="lf-row lf-h2" style={{ fontSize: 16, gap: 8 }}><CloudUpload size={18} className="lf-se__pending-icon" />Changes not published yet</h2>
          <p className="lf-caption">Saved, but visitors still see the published version. Publish to show them, or discard to go back.</p>
        </div>
        <div className="lf-row">
          <Button variant="ghost" onClick={() => setAsk(true)} disabled={pending}>Discard changes</Button>
          <Button variant="primary" loading={pending} onClick={() => run(() => publishProjectChanges(projectId))}>Publish changes</Button>
        </div>
      </div>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{tags.map(([l, c]) => <Tag key={l} color={c} dot>{l}</Tag>)}</div>
      <Dialog open={ask} onOpenChange={setAsk} size="sm" title="Discard unpublished changes?"
        description={`${lost ? `${lost[0]!.toUpperCase()}${lost.slice(1)} ${added + (changes.cover ? 1 : 0) + (changes.instructions === 'new' ? 1 : 0) === 1 ? 'is' : 'are'} removed${removed ? ', and ' : '. '}` : ''}${removed ? `${removed === 1 ? 'the photo you removed comes' : 'the photos you removed come'} back. ` : ''}Visitors keep seeing what they see now.`}
        footer={<><Button variant="ghost" onClick={() => setAsk(false)}>Cancel</Button><Button variant="primary" loading={pending} onClick={() => { setAsk(false); run(() => discardProjectChanges(projectId)); }}>Discard changes</Button></>} />
    </section>
  );
}

export function CoverGallery({ projectId, media, coverId, changes = null }: { projectId: string; media: MediaRef[]; coverId: string | null; changes?: MediaChanges | null }) {
  const fresh = new Set(changes?.added ?? []); const gone = changes?.removed ?? [];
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
        <div className="lf-thumb lf-se__cover">{cover ? <img src={cover.url} alt="Cover" /> : <span className="lf-caption">No cover yet</span>}{changes?.cover && <span className="lf-pill lf-pill--info" style={{ left: 8, top: 8 }}>{cover ? 'New cover' : 'Cover removed'}</span>}</div>
        <div><Button size="sm" variant="secondary" leadingIcon={<ImagePlus size={14} />} loading={pending} onClick={() => replace.current?.click()}>{cover ? 'Replace cover' : 'Add cover'}</Button></div>
        <input ref={replace} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => upload(e.target.files, true)} />
      </div>
      <div className="lf-stack" style={{ gap: 6, minWidth: 0 }}>
        <span className="lf-se__label">Gallery · {media.length}{fresh.size || gone.length ? ` · ${[fresh.size && `${fresh.size} new`, gone.length && `${gone.length} removed`].filter(Boolean).join(', ')} — not published` : ''}</span>
        <div className="lf-se__strip">
          {media.map((m) => (
            <figure key={m.id} className="lf-thumb lf-se__shot">
              <img src={m.url} alt="" />
              {m.id === coverId ? <span className="lf-pill" style={{ left: 6, top: 6 }}>Cover</span> : fresh.has(m.id) && <span className="lf-pill lf-pill--new" style={{ left: 6, top: 6 }}>New</span>}
              <div className="lf-photo__tools">
                {m.id !== coverId && <Tooltip content="Make cover"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Star size={14} />} aria-label="Make cover" onClick={() => run(() => setCover(projectId, m.id))} /></Tooltip>}
                <Tooltip content="Remove"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Trash2 size={14} />} aria-label="Remove photo" onClick={() => run(() => removeProjectPhoto(projectId, m.id), 'Photo removed')} /></Tooltip>
              </div>
            </figure>
          ))}
          {gone.map((m) => (
            <figure key={m.id} className="lf-thumb lf-se__shot lf-se__shot--gone" title="Removed — still shown to visitors until you publish changes">
              <img src={m.url} alt="" /><span className="lf-pill" style={{ left: 6, bottom: 6 }}>Removed</span>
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
