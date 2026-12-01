import { Blocks, Camera, ChevronLeft, ChevronRight, CloudUpload, FileText, Globe, ImagePlus, Images, Link2, Play, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Button, Dialog, Field, IconButton, Input, Tag, Tooltip, useToast } from 'ultima-ds';
import { addProjectLink, addProjectPhotos, discardProjectChanges, removeProjectLink, publishProjectChanges, removeInstructions, removeProjectPhoto, reorderProjectPhotos, setCover, uploadInstructions, uploadModel, type ActionState } from '@/actions/studio';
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
    ...(changes.reordered ? [['New photo order', 'info'] as [string, 'info']] : []),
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
  // 순서 바꾸기 (04-05): 끌어 놓거나 ← → 버튼으로. 바로 보이고, 서버가 거절하면 다시 읽는 순서로 돌아간다
  const [order, setOrder] = useState(() => media.map((m) => m.id));
  useEffect(() => setOrder(media.map((m) => m.id)), [media]);
  const shown = order.map((id) => media.find((m) => m.id === id)).filter((m): m is MediaRef => !!m);
  const drag = useRef<number | null>(null);
  const moveTo = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order]; const [x] = next.splice(from, 1); next.splice(to, 0, x!);
    setOrder(next); run(() => reorderProjectPhotos(projectId, next));
  };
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
          {shown.map((m, n) => (
            <figure key={m.id} className="lf-thumb lf-se__shot" draggable onDragStart={() => { drag.current = n; }} onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (drag.current !== null) moveTo(drag.current, n); drag.current = null; }}>
              <img src={m.url} alt="" />
              {m.id === coverId ? <span className="lf-pill" style={{ left: 6, top: 6 }}>Cover</span> : fresh.has(m.id) && <span className="lf-pill lf-pill--new" style={{ left: 6, top: 6 }}>New</span>}
              <div className="lf-photo__tools">
                {m.id !== coverId && <Tooltip content="Make cover"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Star size={14} />} aria-label="Make cover" onClick={() => run(() => setCover(projectId, m.id))} /></Tooltip>}
                <Tooltip content="Remove"><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Trash2 size={14} />} aria-label="Remove photo" onClick={() => run(() => removeProjectPhoto(projectId, m.id), 'Photo removed')} /></Tooltip>
              </div>
              {shown.length > 1 && <div className="lf-photo__order">
                <IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<ChevronLeft size={14} />} aria-label={`Move photo ${n + 1} earlier`} disabled={n === 0 || pending} onClick={() => moveTo(n, n - 1)} />
                <IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<ChevronRight size={14} />} aria-label={`Move photo ${n + 1} later`} disabled={n === shown.length - 1 || pending} onClick={() => moveTo(n, n + 1)} />
              </div>}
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
        <span className="lf-caption">JPEG, PNG, WebP · up to 20 MB each. Drop files on Add · drag photos to change their order.</span>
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

// 링크와 영상 (06-22, Figma S02 · Links and videos): 링크만 남긴다 — 유튜브 · 비메오는 프로젝트 페이지에서 공식 플레이어로
type Link = { id: string; provider: 'instagram' | 'files' | 'flickr' | 'rebrickable' | 'url'; url: string | null; label: string; title: string; embed: { kind: 'youtube' | 'vimeo'; id: string } | null; sharedAt: string | null };
const SITE: Record<Link['provider'], [string, typeof Camera]> = { instagram: ['Instagram', Camera], flickr: ['Flickr', Images], rebrickable: ['Rebrickable', Blocks], url: ['', Globe], files: ['Your files', Globe] };
export function LinksField({ projectId, links }: { projectId: string; links: Link[] }) {
  const [pending, run] = useAct(); const [raw, setRaw] = useState(''); const [error, setError] = useState<string | null>(null);
  const [adding, startAdd] = useTransition(); const router = useRouter(); const { toast } = useToast();
  const add = () => startAdd(async () => {
    if (!raw.trim()) return;
    const r = await addProjectLink(projectId, raw);
    if (r?.error) { setError(r.error); return; }
    setError(null); setRaw(''); toast({ title: r?.message ?? 'Link added', tone: 'success' }); router.refresh();
  });
  return (
    <section className="lf-panel lf-stack lf-se__card" aria-label="Links and videos">
      <div><h2 className="lf-h2">Links and videos</h2><p className="lf-caption">Point to where this build lives elsewhere. Nothing is copied — videos play from YouTube or Vimeo.</p></div>
      <form className="lf-row lf-se__linkadd" style={{ gap: 8, alignItems: 'flex-start' }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="lf-grow" style={{ minWidth: 0 }}>
          <Field label="Link" error={error ?? undefined}><Input type="url" inputMode="url" value={raw} onChange={(e) => { setRaw(e.currentTarget.value); if (error) setError(null); }} placeholder="Paste a link — YouTube, Vimeo, Instagram, Flickr, Rebrickable or any page" leadingIcon={<Link2 size={16} />} /></Field>
        </div>
        <Button type="submit" variant="secondary" loading={adding} disabled={!raw.trim()} style={{ marginTop: 22 }}>Add link</Button>
      </form>
      {links.length > 0 && (
        <ul className="lf-stack lf-se__links" style={{ gap: 8 }}>
          {links.map((l) => {
            const [site, Icon] = l.embed ? [l.embed.kind === 'youtube' ? 'YouTube' : 'Vimeo', Play] as const : SITE[l.provider];
            const host = l.url ? l.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : '';
            const name = l.title || (l.sharedAt || l.label ? `Imported from ${site}` : host);
            return (
              <li key={l.id} className="lf-row lf-se__link">
                <span className="lf-se__linkicon" aria-hidden><Icon size={16} /></span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <b className="lf-clamp1">{name}</b>
                  <span className="lf-caption lf-clamp1">{[site || host.split('/')[0], l.label, l.embed ? 'plays on the project page' : 'link only'].filter(Boolean).join(' · ')}</span>
                </span>
                {l.embed && <Tag color="info">Video</Tag>}
                <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={`Remove ${name}`} disabled={pending} onClick={() => run(() => removeProjectLink(projectId, l.id))} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>Only YouTube and Vimeo play here. For photos from other sites, save them and add them to the gallery.</p>
    </section>
  );
}
