import { Blocks, Camera, ChevronLeft, ChevronRight, CloudUpload, FileText, Globe, ImagePlus, Images, Link2, Play, Plus, Star, Trash2, Upload, X } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Alert, Button, Dialog, Field, IconButton, Input, Tag, Tooltip, useToast } from 'ultima-ds';
import { addProjectLink, addProjectPhotos, discardProjectChanges, removeProjectLink, publishProjectChanges, removeProjectPhoto, reorderProjectPhotos, setCover, uploadModel, type ActionState } from '@/actions/studio';
import type { MediaChanges } from '@api/lib/published-media';
import type { MediaRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { videoStill } from '@/lib/video-still';
import { bytes } from './Bits';

type Result = ActionState | undefined | void;

function useAct() {
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter(); const t = useT();
  const run = (fn: () => Promise<Result>, ok?: string) => start(async () => {
    const r = await fn();
    if (r?.error) toast({ title: t(r.error), tone: 'danger' }); else if (r?.message || ok) toast({ title: r?.message ? t(r.message) : ok!, tone: 'success' });
    router.refresh();
  });
  return [pending, run] as const;
}

/** 공개된 프로젝트에서 아직 공개 안 된 사진 · 표지 · 설명서 변경 — 공개하거나 버린다 (Litor에서 올린 것도 여기 모인다) */
export function UnpublishedChanges({ projectId, changes }: { projectId: string; changes: MediaChanges }) {
  const [pending, run] = useAct(); const [ask, setAsk] = useState(false); const t = useT();
  const added = changes.added.length; const removed = changes.removed.length;
  const tags: [string, 'success' | 'danger' | 'info'][] = [
    ...(added ? [[`+${t.plural(added, 'photo')}`, 'success'] as [string, 'success']] : []),
    ...(removed ? [[t('{photos} removed', { photos: t.plural(removed, 'photo') }), 'danger'] as [string, 'danger']] : []),
    ...(changes.cover ? [[t('New cover'), 'info'] as [string, 'info']] : []),
    ...(changes.instructions ? [[changes.instructions === 'new' ? t('New instructions PDF') : t('Instructions PDF removed'), 'info'] as [string, 'info']] : []),
    ...(changes.reordered ? [[t('New photo order'), 'info'] as [string, 'info']] : []),
  ];
  const lost = [added && t('the {photos}', { photos: t.plural(added, 'new photo') }), changes.cover && t('the new cover'), changes.instructions === 'new' && t('the new instructions PDF')].filter(Boolean).join(', ');
  const lostOne = added + (changes.cover ? 1 : 0) + (changes.instructions === 'new' ? 1 : 0) === 1;
  const discardText = [
    lost && t(lostOne ? (removed ? '{items} is removed, and' : '{items} is removed.') : (removed ? '{items} are removed, and' : '{items} are removed.'), { items: lost }),
    removed && t(removed === 1 ? 'the photo you removed comes back.' : 'the photos you removed come back.'),
    t('Visitors keep seeing what they see now.'),
  ].filter(Boolean).join(' ');
  return (
    <section className="lf-panel lf-stack lf-se__pending" aria-label={t('Unpublished changes')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }}>
        <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 240 }}>
          <h2 className="lf-row lf-h2" style={{ fontSize: 16, gap: 8 }}><CloudUpload size={18} className="lf-se__pending-icon" />{t('Changes not published yet')}</h2>
          <p className="lf-caption">{t('Saved, but visitors still see the published version. Publish to show them, or discard to go back.')}</p>
        </div>
        <div className="lf-row">
          <Button variant="ghost" onClick={() => setAsk(true)} disabled={pending}>{t('Discard changes')}</Button>
          <Button variant="primary" loading={pending} onClick={() => run(() => publishProjectChanges(projectId))}>{t('Publish changes')}</Button>
        </div>
      </div>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{tags.map(([l, c]) => <Tag key={l} color={c} dot>{l}</Tag>)}</div>
      <Dialog open={ask} onOpenChange={setAsk} size="sm" title={t('Discard unpublished changes?')}
        description={`${discardText[0]!.toUpperCase()}${discardText.slice(1)}`}
        footer={<><Button variant="ghost" onClick={() => setAsk(false)}>{t('Cancel')}</Button><Button variant="primary" loading={pending} onClick={() => { setAsk(false); run(() => discardProjectChanges(projectId)); }}>{t('Discard changes')}</Button></>} />
    </section>
  );
}

// 갤러리 동영상 (IMP-02): lib/media의 MAX_VIDEO_BYTES와 같은 한도 — 올리기 전에 알려 준다 (서버가 다시 본다)
const MAX_VIDEO_MB = 100;
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** 표지(크게) + 갤러리 줄 — 사진 · 동영상을 올리고, 표지로 정하고(사진만), 순서를 바꾸고, 지운다 */
export function CoverGallery({ projectId, media, coverId, changes = null }: { projectId: string; media: MediaRef[]; coverId: string | null; changes?: MediaChanges | null }) {
  const t = useT();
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
  const { toast } = useToast();
  const upload = (files: FileList | null, asCover = false) => {
    if (!files?.length) return;
    const list = [...files];
    const photos = list.filter((x) => !x.type.startsWith('video/'));
    // 동영상은 하나씩 따로 보낸다 (요청 하나가 커지지 않게), 포스터 · 길이는 브라우저가 읽어 함께
    const videos = list.filter((x) => x.type.startsWith('video/') && !asCover);
    const wrong = list.find((x) => x.type.startsWith('video/') && (asCover || !VIDEO_TYPES.includes(x.type) || x.size > MAX_VIDEO_MB * 1024 * 1024));
    if (wrong) toast({ title: asCover ? t('A video can’t be the cover. Choose a photo.') : t('{name}: videos can be MP4, MOV or WebM, up to {mb} MB.', { name: wrong.name, mb: MAX_VIDEO_MB }), tone: 'danger' });
    const ok = videos.filter((x) => x !== wrong);
    if (input.current) input.current.value = ''; if (replace.current) replace.current.value = '';
    if (!photos.length && !ok.length) return;
    run(async () => {
      try {
        let last: Result;
        if (photos.length) {
          const f = new FormData(); for (const x of photos) f.append('photos', x);
          if (asCover) f.set('cover', 'on');
          last = await addProjectPhotos(projectId, f);
          if (last?.error) return last;
        }
        for (const v of ok) {
          const { poster, duration } = await videoStill(v);
          const f = new FormData(); f.append('photos', v);
          if (poster) f.append('poster:0', poster, 'poster.jpg');
          if (duration) f.set('duration:0', String(duration));
          last = await addProjectPhotos(projectId, f);
          if (last?.error) return last;
        }
        return last;
      } catch { return { error: t('Couldn’t upload. Check your connection and try again.') }; }
    });
  };
  return (
    <div className="lf-se__media">
      <div className="lf-stack" style={{ gap: 6 }}>
        <span className="lf-se__label">{t('Cover')}</span>
        <div className="lf-thumb lf-se__cover">{cover ? <img src={cover.url} alt={t('Cover')} /> : <span className="lf-caption">{t('No cover yet')}</span>}{changes?.cover && <span className="lf-pill lf-pill--info" style={{ left: 8, top: 8 }}>{cover ? t('New cover') : t('Cover removed')}</span>}</div>
        <div><Button size="sm" variant="secondary" leadingIcon={<ImagePlus size={14} />} loading={pending} onClick={() => replace.current?.click()}>{cover ? t('Replace cover') : t('Add cover')}</Button></div>
        <input ref={replace} type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden onChange={(e) => upload(e.target.files, true)} />
      </div>
      <div className="lf-stack" style={{ gap: 6, minWidth: 0 }}>
        <span className="lf-se__label">{t('Gallery · {n}', { n: media.length })}{fresh.size || gone.length ? ` · ${[fresh.size && t('{n} new', { n: fresh.size }), gone.length && t('{n} removed', { n: gone.length })].filter(Boolean).join(', ')} — ${t('not published')}` : ''}</span>
        <div className="lf-se__strip">
          {shown.map((m, n) => {
            const video = m.kind === 'video';
            return (
              <figure key={m.id} className="lf-thumb lf-se__shot" draggable onDragStart={() => { drag.current = n; }} onDragOver={(e) => e.preventDefault()} data-kind={m.kind}
                onDrop={(e) => { e.preventDefault(); if (drag.current !== null) moveTo(drag.current, n); drag.current = null; }}>
                {video ? (m.poster ? <img src={m.poster} alt="" /> : <video src={`${m.url}#t=0.1`} muted playsInline preload="metadata" aria-hidden />) : <img src={m.url} alt="" />}
                {video && <span className="lf-pill lf-se__vid" style={{ right: 6, top: 6 }}><Play size={10} aria-hidden />{m.durationS ? clock(m.durationS) : t('Video')}</span>}
                {m.id === coverId ? <span className="lf-pill" style={{ left: 6, top: 6 }}>{t('Cover')}</span> : fresh.has(m.id) && <span className="lf-pill lf-pill--new" style={{ left: 6, top: 6 }}>{t('New')}</span>}
                <div className="lf-photo__tools">
                  {m.id !== coverId && !video && <Tooltip content={t('Make cover')}><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Star size={14} />} aria-label={t('Make cover')} onClick={() => run(() => setCover(projectId, m.id))} /></Tooltip>}
                  <Tooltip content={t('Remove')}><IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<Trash2 size={14} />} aria-label={video ? t('Remove video') : t('Remove photo')} onClick={() => run(() => removeProjectPhoto(projectId, m.id), video ? t('Video removed') : t('Photo removed'))} /></Tooltip>
                </div>
                {/* 순서 (04-05 · IMP-02): 끌어 놓기 말고도 ← → 단추 — 키보드로 닿는다 (손을 대지 않아도 Tab으로 보인다) */}
                {shown.length > 1 && <div className="lf-photo__order">
                  <IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<ChevronLeft size={14} />} aria-label={t(video ? 'Move video {n} earlier' : 'Move photo {n} earlier', { n: n + 1 })} disabled={n === 0 || pending} onClick={() => moveTo(n, n - 1)} />
                  <IconButton size="sm" variant="secondary" background="var(--lf-glass)" icon={<ChevronRight size={14} />} aria-label={t(video ? 'Move video {n} later' : 'Move photo {n} later', { n: n + 1 })} disabled={n === shown.length - 1 || pending} onClick={() => moveTo(n, n + 1)} />
                </div>}
              </figure>
            );
          })}
          {gone.map((m) => (
            <figure key={m.id} className="lf-thumb lf-se__shot lf-se__shot--gone" title={t('Removed — still shown to visitors until you publish changes')}>
              <img src={m.url} alt="" /><span className="lf-pill" style={{ left: 6, bottom: 6 }}>{t('Removed')}</span>
            </figure>
          ))}
          <button type="button" className="lf-se__shot lf-se__add" onClick={() => input.current?.click()} disabled={pending}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
            <Plus size={16} /><span>{pending ? t('Uploading…') : t('Add')}</span>
          </button>
        </div>
        <span className="lf-caption">{t('Photos: JPEG, PNG, WebP up to 20 MB. Videos: MP4, MOV or WebM up to {mb} MB. Drop files on Add. Drag them or use the arrows to change the order.', { mb: MAX_VIDEO_MB })}</span>
        <input ref={input} type="file" accept={`image/jpeg,image/png,image/webp,image/gif,${VIDEO_TYPES.join(',')}`} multiple hidden aria-label={t('Add photos or videos')} onChange={(e) => upload(e.target.files)} />
      </div>
    </div>
  );
}

/** 새 버전 올리기 — 점선 상자 (끌어다 놓기도) */
export function ModelUpload({ projectId, first, compact }: { projectId: string; first: boolean; compact?: boolean }) {
  const [state, action, pending] = useActionState((s: ActionState, f: FormData) => uploadModel(projectId, s, f), undefined);
  const [name, setName] = useState(''); const t = useT();
  const { toast } = useToast(); const router = useRouter(); const form = useRef<HTMLFormElement>(null); const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state?.ok) { toast({ title: state.message ?? t.ctx('Uploaded', 'toast'), tone: 'success' }); form.current?.reset(); setName(''); router.refresh(); } }, [state, toast, router]);
  return (
    <form ref={form} action={action} className="lf-stack" style={{ gap: 12 }} id="upload">
      {state?.error && <Alert tone="danger" title={state.error} />}
      <label className="lf-model-drop" data-compact={compact || undefined}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f && file.current) { const dt = new DataTransfer(); dt.items.add(f); file.current.files = dt.files; setName(f.name); } }}>
        <span className="lf-iconbox"><CloudUpload size={18} /></span>
        <span style={{ fontWeight: 500 }}>{name || (first ? t('Upload your model') : t('Upload a new version'))}</span>
        <span className="lf-caption">{t('Studio (.io) or LDraw (.ldr, .mpd) · up to 64 MB · old versions are kept')}</span>
        <input ref={file} type="file" name="model" accept=".io,.ldr,.mpd,.litor" required className="lf-visually-hidden" onChange={(e) => setName(e.target.files?.[0]?.name ?? '')} />
      </label>
      {name && <>
        {!first && <Field label={t('What changed?')} optional><Input name="label" placeholder={t('Longer legs, new cockpit')} maxLength={120} /></Field>}
        <div className="lf-row lf-row--between lf-row--wrap">
          {!first ? <label className="lf-check"><input type="checkbox" name="makeCurrent" value="on" defaultChecked /> {t('Make it the current version when ready')}</label> : <span />}
          <Button type="submit" variant="primary" loading={pending}>{t('Upload')}</Button>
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
  const [adding, startAdd] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const add = () => startAdd(async () => {
    if (!raw.trim()) return;
    const r = await addProjectLink(projectId, raw);
    if (r?.error) { setError(r.error); return; }
    setError(null); setRaw(''); toast({ title: r?.message ?? t('Link added'), tone: 'success' }); router.refresh();
  });
  return (
    <section className="lf-panel lf-stack lf-se__card" aria-label={t('Links and videos')}>
      <div><h2 className="lf-h2">{t('Links and videos')}</h2><p className="lf-caption">{t('Link to this build on other sites. Nothing is copied — videos play from YouTube or Vimeo.')}</p></div>
      <form className="lf-row lf-se__linkadd" style={{ gap: 8, alignItems: 'flex-start' }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="lf-grow" style={{ minWidth: 0 }}>
          <Field label={t('Link')} error={error ?? undefined}><Input type="url" inputMode="url" value={raw} onChange={(e) => { setRaw(e.currentTarget.value); if (error) setError(null); }} placeholder={t('Paste a link — YouTube, Vimeo, Instagram, Flickr, Rebrickable or any page')} leadingIcon={<Link2 size={16} />} /></Field>
        </div>
        <Button type="submit" variant="secondary" loading={adding} disabled={!raw.trim()} style={{ marginTop: 22 }}>{t('Add link')}</Button>
      </form>
      {links.length > 0 && (
        <ul className="lf-stack lf-se__links" style={{ gap: 8 }}>
          {links.map((l) => {
            const [rawSite, Icon] = l.embed ? [l.embed.kind === 'youtube' ? 'YouTube' : 'Vimeo', Play] as const : SITE[l.provider];
            const site = rawSite && t(rawSite);
            const host = l.url ? l.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : '';
            const name = l.title || (l.sharedAt || l.label ? t('Imported from {site}', { site }) : host);
            return (
              <li key={l.id} className="lf-row lf-se__link">
                <span className="lf-se__linkicon" aria-hidden><Icon size={16} /></span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <b className="lf-clamp1">{name}</b>
                  <span className="lf-caption lf-clamp1">{[site || host.split('/')[0], l.label, l.embed ? t('plays on the work page') : t('link only')].filter(Boolean).join(' · ')}</span>
                </span>
                {l.embed && <Tag color="info">{t('Video')}</Tag>}
                <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Remove {name}', { name })} disabled={pending} onClick={() => run(() => removeProjectLink(projectId, l.id))} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('Only YouTube and Vimeo play here. For photos from other sites, save them and add them to the gallery.')}</p>
    </section>
  );
}
