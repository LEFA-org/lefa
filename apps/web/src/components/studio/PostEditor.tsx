'use client';
import { Box, ImagePlus, X } from 'lucide-react';
import { useActionState, useMemo, useRef, useState } from 'react';
import { Alert, Button, Field, NativeSelect, SegmentedControl, Textarea } from 'ultima-ds';
import { savePost, type ActionState } from '@/app/studio/actions';
import type { MediaRef } from '@/lib/view';

type ProjectOpt = { id: string; title: string; has3d: boolean };
type Initial = { id: string; kind: string; body: string; visibility: string; projectId: string | null; with3d: boolean; media: MediaRef[] } | null;

export function PostEditor({ initial, projects, presetProject }: { initial: Initial; projects: ProjectOpt[]; presetProject?: string }) {
  const [state, action, pending] = useActionState((s: ActionState, f: FormData) => savePost(initial?.id ?? null, s, f), undefined);
  const [kind, setKind] = useState(initial?.kind ?? 'progress');
  const [projectId, setProjectId] = useState(initial?.projectId ?? presetProject ?? '');
  const [keep, setKeep] = useState(initial?.media ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => files.map((f) => ({ f, url: URL.createObjectURL(f) })), [files]);
  const project = projects.find((p) => p.id === projectId);
  const submit = (visibility: string) => (f: FormData) => { f.set('visibility', visibility); f.delete('photos'); files.forEach((x) => f.append('photos', x)); return action(f); };
  const [visibility, setVisibility] = useState(initial?.visibility && initial.visibility !== 'draft' ? initial.visibility : 'public');
  return (
    <form action={submit(visibility)} className="lf-stack" style={{ gap: 20 }}>
      {state?.error && <Alert tone="danger" title={state.error} />}
      <input type="hidden" name="kind" value={kind} />
      <SegmentedControl aria-label="Post type" value={kind} onValueChange={setKind} fullWidth options={[{ value: 'progress', label: 'Progress' }, { value: 'showcase', label: 'Showcase' }, { value: 'general', label: 'General' }]} />
      <Field label="What’s new?"><Textarea name="body" defaultValue={initial?.body} rows={6} maxLength={5000} placeholder={kind === 'progress' ? 'What did you build today? What are you stuck on?' : 'Tell people about it.'} /></Field>
      <div className="lf-stack">
        <span className="lf-caption" style={{ fontWeight: 500 }}>Photos</span>
        <div className="lf-photo-grid">
          {keep.map((m) => (
            <figure key={m.id} className="lf-thumb lf-photo"><img src={m.url} alt="" /><input type="hidden" name="keep" value={m.id} />
              <button type="button" className="lf-overlay-btn" aria-label="Remove photo" onClick={() => setKeep(keep.filter((x) => x.id !== m.id))}><X size={14} /></button></figure>
          ))}
          {previews.map(({ f, url }) => (
            <figure key={url} className="lf-thumb lf-photo"><img src={url} alt="" />
              <button type="button" className="lf-overlay-btn" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}><X size={14} /></button></figure>
          ))}
          {keep.length + files.length < 10 && <button type="button" className="lf-photo lf-photo--add" onClick={() => input.current?.click()}><ImagePlus size={20} /><span>Add photos</span><span className="lf-caption">Up to 10</span></button>}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10 - keep.length)); e.target.value = ''; }} />
      </div>
      <div className="lf-two-col" style={{ gap: 16 }}>
        <Field label="Project" helper="Linking a project shows it under the post and in its build log.">
          <NativeSelect name="projectId" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</NativeSelect>
        </Field>
        <Field label="Who can see it">
          <NativeSelect value={visibility} onChange={(e) => setVisibility(e.target.value)}><option value="public">Everyone</option><option value="followers">Followers</option><option value="private">Only me</option></NativeSelect>
        </Field>
      </div>
      {project?.has3d && <label className="lf-check"><input type="checkbox" name="with3d" defaultChecked={initial ? initial.with3d : true} /> <Box size={16} /> Attach the current 3D model, so people can open it and pin comments</label>}
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}>
        <Button type="submit" variant="ghost" formAction={submit('draft')} disabled={pending}>Save draft</Button>
        <Button type="submit" variant="primary" loading={pending}>{initial && initial.visibility !== 'draft' ? 'Save' : 'Post'}</Button>
      </div>
    </form>
  );
}
