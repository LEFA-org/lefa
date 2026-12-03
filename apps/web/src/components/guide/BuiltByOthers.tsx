import { Blocks, Flag, ImagePlus, Lock, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Dialog, DropdownMenu, EmptyState, Field, IconButton, MenuItem, NativeSelect, Radio, Textarea, useToast } from 'ultima-ds';
import { deleteBuildRecord, saveBuildRecord } from '@/actions/guide';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { useLoginPrompt } from '@/components/LoginPrompt';
import { MediaLightbox } from '@/components/MediaLightbox';
import { ReportDialog } from '@/components/ReportDialog';
import { useConfirm } from '@/components/Confirm';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Tag } from '@/ui';
import { MAX_BUILD_PHOTOS, MAX_BUILD_REVIEW } from '@api/lib/guide/kinds';
import type { BuildItem } from '@api/lib/guide/builds';
import { profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/project';

type Data = Awaited<ReturnType<typeof load>>;

/** "Built by others" (10-08): 다른 사람이 설명서대로 만든 것. 만든 사람의 원작 사진 · 갤러리와 섞지 않는다 */
export function BuiltByOthers() {
  const d = useLoaderData() as unknown as Data; const t = useT(); const prompt = useLoginPrompt();
  const { p, viewerId, guide } = d;
  const items = (guide.builds ?? []) as unknown as BuildItem[];
  const mine = items.find((b) => b.mine) ?? null;
  const others = items.filter((b) => !b.mine);
  const [edit, setEdit] = useState(false);
  return (
    <section className="lf-guide-builds lf-stack" aria-label={t('Built by others')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <div>
          <h2 className="lf-h2">{t('Built by others')}</h2>
          <p className="lf-caption">{t('Builds from {creator}’s instructions, shared by the people who made them. They’re kept apart from the creator’s own photos.', { creator: p.owner.displayName })}</p>
        </div>
        {!p.isOwner && <Button variant={mine ? 'secondary' : 'primary'} size="sm" leadingIcon={mine ? <Pencil size={14} /> : <Blocks size={14} />} onClick={() => (viewerId ? setEdit(true) : prompt('record your build'))}>{mine ? t('Edit my record') : t('I built this')}</Button>}
      </div>
      {mine && <BuildCard b={mine} projectId={p.id} onEdit={() => setEdit(true)} />}
      {others.length > 0 ? <ul className="lf-guide-buildlist">{others.map((b) => <li key={b.id}><BuildCard b={b} projectId={p.id} /></li>)}</ul>
        : !mine && <EmptyState icon={<Blocks size={20} />} title={t('No one has shared a build yet')} description={t(p.isOwner ? 'When someone builds this and shares it, it shows up here and you get a notification.' : 'Built it? Be the first to show it.')} />}
      {edit && <BuildDialog existing={mine} onClose={() => setEdit(false)} />}
    </section>
  );
}

function BuildCard({ b, projectId, onEdit }: { b: BuildItem; projectId: string; onEdit?: () => void }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter(); const ask = useConfirm();
  const [light, setLight] = useState<number | null>(null); const [reporting, setReporting] = useState(false); const [pending, start] = useTransition();
  const remove = async () => { if (!(await ask({ title: t('Delete your build record? Its photos are deleted too.'), confirmLabel: t('Delete') }))) return; start(async () => { const r = await deleteBuildRecord(projectId); if (r?.error) toast({ title: r.error, tone: 'danger' }); else toast({ title: t('Deleted'), tone: 'success' }); router.refresh(); }); };
  return (
    <article className="lf-panel lf-guide-build" data-mine={b.mine || undefined}>
      <header className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}>
        <Link href={profileHref(b.author)}><CreatorAvatar c={b.author} size="sm" /></Link>
        <div className="lf-grow" style={{ minWidth: 0 }}>
          <Link href={profileHref(b.author)} className="lf-proj-owner__name">{b.mine ? t('You') : b.author.displayName}</Link>
          <div className="lf-caption">{[b.revision !== null && `${t('Built v{n}', { n: b.revision })}${b.isCurrent ? ` · ${t('current model')}` : ''}`, t.ago(b.createdAt)].filter(Boolean).join(' · ')}</div>
        </div>
        {b.mine && (b.isPublic ? <Tag color="success" dot={false}>{t('Public')}</Tag> : <Tag color="neutral" dot={false}><Lock size={12} aria-hidden /> {t('Only you')}</Tag>)}
        {b.mine
          ? <DropdownMenu aria-label={t('More')} width={200} trigger={<IconButton variant="ghost" size="sm" icon={<MoreHorizontal size={16} />} aria-label={t('More')} />}>
              <MenuItem icon={<Pencil size={16} />} onClick={onEdit}>{t('Edit')}</MenuItem>
              <MenuItem icon={<Trash2 size={16} />} onClick={remove}>{pending ? t('Deleting…') : t('Delete')}</MenuItem>
            </DropdownMenu>
          : <DropdownMenu aria-label={t('More')} width={200} trigger={<IconButton variant="ghost" size="sm" icon={<MoreHorizontal size={16} />} aria-label={t('More')} />}>
              <MenuItem icon={<Flag size={16} />} onClick={() => setReporting(true)}>{t('Report this build')}</MenuItem>
            </DropdownMenu>}
      </header>
      {b.hidden && <Alert tone="warning" title={t('Lefa hid this record')}>{[b.hidden.reason, b.hidden.message].filter(Boolean).join(' — ')}</Alert>}
      {b.review && <p className="lf-guide-build__review">{b.review}</p>}
      {!b.review && b.photos.length === 0 && <p className="lf-caption">{t('Built it, no notes.')}</p>}
      {b.photos.length > 0 && (
        <ul className="lf-guide-build__photos">
          {b.photos.map((m, i) => <li key={m.id}><button type="button" onClick={() => setLight(i)} aria-label={t('Open photo {n}', { n: i + 1 })}><img src={m.url} alt="" loading="lazy" width={m.width ?? undefined} height={m.height ?? undefined} /></button></li>)}
        </ul>
      )}
      <MediaLightbox media={b.photos} index={light} onIndex={setLight} onClose={() => setLight(null)} alt={t('Build by {name}', { name: b.author.displayName })} />
      {!b.mine && <ReportDialog kind="build" targetId={b.id} userId={b.author.id} name={b.author.displayName} open={reporting} onOpenChange={setReporting} />}
    </article>
  );
}

function BuildDialog({ existing, onClose }: { existing: BuildItem | null; onClose: () => void }) {
  const d = useLoaderData() as unknown as Data; const t = useT(); const { toast } = useToast(); const router = useRouter();
  const { p, guide } = d;
  const versions = guide.versions;
  const [version, setVersion] = useState(String(existing?.revision ?? p.current?.number ?? versions[0]?.number ?? ''));
  const [review, setReview] = useState(existing?.review ?? '');
  const [isPublic, setPublic] = useState(existing ? existing.isPublic : guide.buildsPublicOk);
  const [keep, setKeep] = useState(existing?.photos.map((m) => m.id) ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null); const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const room = MAX_BUILD_PHOTOS - keep.length - files.length;
  const keptPhotos = (existing?.photos ?? []).filter((m) => keep.includes(m.id));
  const add = (list: FileList | null) => { if (!list) return; const picked = [...list].filter((x) => x.type.startsWith('image/')); /* 입력을 비우기 전에 복사 — FileList는 살아 있다 */ setFiles((f) => [...f, ...picked].slice(0, MAX_BUILD_PHOTOS - keep.length)); };
  const submit = () => start(async () => {
    const f = new FormData();
    f.set('projectId', p.id); if (version) f.set('version', version); f.set('review', review); if (isPublic) f.set('isPublic', 'on');
    f.set('keepSent', '1'); for (const k of keep) f.append('keep', k); for (const x of files) f.append('photos', x);
    const r = await saveBuildRecord(f);
    if (r?.error) { setError(r.error); return; }
    toast({ title: t(r?.message ?? 'Saved'), tone: 'success' }); router.refresh(); onClose();
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={existing ? t('Edit your build record') : t('I built this')} description={t('Tell people you built it. Your photos stay here — they never go into the creator’s gallery.')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" loading={pending} onClick={submit}>{existing ? t('Save') : t('Add my build')}</Button></>}>
      <div className="lf-stack" style={{ gap: 14 }}>
        {error && <Alert tone="danger" title={t(error)} />}
        {versions.length > 1 && (
          <Field label={t('Which version did you build?')}>
            <NativeSelect value={version} onChange={(e) => setVersion(e.target.value)} aria-label={t('Version')}>
              {versions.map((v) => <option key={v.number} value={v.number}>v{v.number}{v.isCurrent ? ` · ${t('current model')}` : ''}</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field label={t('A few words about it')} optional><Textarea value={review} onChange={(e) => setReview(e.currentTarget.value)} rows={3} maxLength={MAX_BUILD_REVIEW} placeholder={t('How did it go? Anything you changed?')} /></Field>
        <div className="lf-stack" style={{ gap: 8 }}>
          <span className="lf-guide-sub">{t('Photos')} <span className="lf-caption">· {t('up to {n}', { n: MAX_BUILD_PHOTOS })}</span></span>
          <ul className="lf-guide-edit-photos">
            {keptPhotos.map((m) => <li key={m.id}><img src={m.url} alt="" /><IconButton size="sm" variant="secondary" icon={<X size={14} />} aria-label={t('Remove photo')} onClick={() => setKeep((k) => k.filter((x) => x !== m.id))} /></li>)}
            {files.map((f, i) => <li key={`${f.name}:${i}`}><img src={URL.createObjectURL(f)} alt="" /><IconButton size="sm" variant="secondary" icon={<X size={14} />} aria-label={t('Remove photo')} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} /></li>)}
            {room > 0 && <li><button type="button" className="lf-guide-addphoto" onClick={() => input.current?.click()}><ImagePlus size={18} /><span>{t('Add')}</span></button></li>}
          </ul>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        </div>
        <div role="radiogroup" aria-label={t('Who can see it')} className="lf-stack" style={{ gap: 8 }}>
          <Radio name="vis" value="public" checked={isPublic} disabled={!guide.buildsPublicOk} onChange={() => setPublic(true)} label={t('Public — shown in “Built by others”, and the creator is told')} />
          <Radio name="vis" value="private" checked={!isPublic} onChange={() => setPublic(false)} label={t('Only me — a private record of what I’ve built')} />
          {!guide.buildsPublicOk && <p className="lf-caption">{t('The creator asks to be asked first before builds are shown, so this can only stay private.')}</p>}
        </div>
      </div>
    </Dialog>
  );
}
