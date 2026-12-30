import { ArrowLeft, ArrowUpRight, ChevronRight, Copy, Eye, EyeOff, Globe, Lock, Send } from 'lucide-react';
import { Children, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Avatar, Button, Checkbox, Tag, useToast } from 'ultima-ds';
import * as actions from '@/actions/publication';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useReleaseHold } from '@/components/publication/ApprovalNotice';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-project-public';
import { picksOf, selectionFor, NO_PICKS, type Picks } from '@api/lib/publication-pick';
import '@/styles/publication.css';

// 공개 설정 (B05): 공개할 항목을 고르고 · 미리 보고 · 검토를 요청하고 · 철회한다. 서버가 승인본을 얼리므로 여기서 고른 것이 곧 방문자가 보는 것.
// 승인 뒤에 끄면 바로 내려가고, 켜면 다시 검토를 받는다 (FR-03)
export const clientLoader = apiClientLoader<typeof load>('studio-project-public');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Visibility settings');

type Data = Awaited<ReturnType<typeof load>>;
type View = NonNullable<Data['preview']>;
type Result = { ok: true } | { error: string };

export default function StudioProjectPublic() {
  const data = useLoaderData<typeof clientLoader>();
  // 요청 · 취소 · 철회로 기록이 바뀌면 고른 것도 새로 시작한다
  return <Settings key={`${data.history[0]?.id}:${data.history[0]?.status}:${data.creator.pending}:${data.creator.approved}`} data={data} />;
}

function Settings({ data }: { data: Data }) {
  const t = useT(); const router = useRouter(); const confirm = useConfirm(); const { toast } = useToast();
  const { available, approved, pending, live, next, creator } = data;
  const last = data.history[0];
  const rejected = !pending && last?.status === 'rejected' ? last : null;
  const takenDown = !pending && !approved && last?.status === 'withdrawn' && last.rejectReason ? last : null;
  // 공개 중이면 반려된 요청이 아니라 공개 중인 것을 보여 준다 — 끈 항목이 다시 켜져 보이지 않게
  const source = pending ?? approved ?? rejected;
  const agreed = (source?.consent ?? {}) as { snsUse?: boolean; coPost?: boolean };
  const [picks, setPicks] = useState<Picks>(source ? picksOf(source.selection) : NO_PICKS);
  const [gallery, setGallery] = useState(!!(creator.pending || creator.approved));
  const [snsUse, setSnsUse] = useState(!!agreed.snsUse);
  const [coPost, setCoPost] = useState(!!agreed.coPost);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const hold = useReleaseHold();

  const pickable = { photos: available.photos, videos: available.videos, coverId: available.coverId, photosMax: available.photosMax };
  const hasMedia = available.photos.length > 1 || available.videos.length > 0;
  const photoCount = Math.min(available.photos.length, available.photosMax);
  const videoCount = available.videos.length ? 1 : 0;
  // 승인한 뒤에 바꾼 것: 항목 · 동의 · 작품 내용
  const dirty = !!approved && (data.changed || JSON.stringify(selectionFor(picks, pickable)) !== JSON.stringify(selectionFor(picksOf(approved.selection), pickable))
    || snsUse !== !!agreed.snsUse || coPost !== !!agreed.coPost);
  const newGallery = gallery && !creator.pending && !creator.approved;
  // 승인본이나 그 뒤의 수정 요청에 들어 있는 항목. 이것을 끄는 것은 검토 없이 바로 반영한다
  const frozen = approved ? [approved, ...(pending ? [pending] : [])] : [];
  const shared = (key: keyof Picks) => frozen.some((r) => picksOf(r.selection)[key]);
  const consented = (key: 'snsUse' | 'coPost') => frozen.some((r) => !!(r.consent as Record<string, unknown> | null)?.[key]);
  // 켜져 있는 것은 언제든 끌 수 있고(승인 전의 요청만 예외), 켜는 것은 검토 대기 중에는 못 한다
  const locked = (checked: boolean, unavailable = false) => busy || (checked ? !!pending && !approved : !!pending || unavailable);
  const sendWork = !pending && (!approved || dirty);
  const sendable = sendWork || (!pending && newGallery);
  const empty = !(picks.media || picks.story || picks.viewer || available.photos.length);

  const status = approved ? (pending ? 'resubmitted' : data.changed ? 'changed' : 'approved') : pending ? 'pending' : 'none';
  const badge = {
    none: { color: 'neutral', label: 'Private' }, pending: { color: 'warning', label: 'Waiting for review' }, approved: { color: 'success', label: 'Public now' },
    changed: { color: 'warning', label: 'Public · has changes' }, resubmitted: { color: 'warning', label: 'Public · changes in review' },
  }[status] as { color: 'neutral' | 'warning' | 'success'; label: string };
  const domain = hostOf(data.publicUrl);
  const subtitle = status === 'none' ? t(data.gated ? 'Only you can see it now. During the closed beta, it goes public on {domain} after an operator checks it.' : 'Choose what to show, then ask an operator to review it.', { domain })
    : status === 'pending' ? t('It isn’t public while we review it.')
    : t('Visitors see the approved version (v{n}).', { n: data.version });

  const show = [picks.author && 'author', picks.media && 'media', picks.story && 'story', picks.viewer && '3d'].filter(Boolean).join(',');
  const previewPath = `/projects/${data.id}?preview=public${show ? `&show=${show}` : ''}`;
  const previewUrl = `${data.previewOrigin}${previewPath}`;
  const shown = approved ? live : data.preview;

  const run = async (calls: (() => Promise<Result>)[], done: string) => {
    setBusy(true);
    try {
      for (const call of calls) {
        const r = await call();
        if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
      }
      toast({ title: t(done), tone: 'success' });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : t('Could not save'), tone: 'danger' });
    } finally { setBusy(false); router.refresh(); }
  };

  const submit = () => {
    const consent = { snsUse, coPost, viewerCopy: picks.viewer };
    void run([
      ...(sendWork ? [() => actions.submit(data.id, selectionFor(picks, pickable), consent)] : []),
      ...(newGallery ? [() => actions.submitCreator({ bio: true, links: true, avatar: true }, consent)] : []),
    ], 'We sent your request');
  };
  const cancel = (id: string) => void run([() => actions.cancel(id)], 'Request canceled');
  const withdraw = async (id: string, work: boolean) => {
    if (!(await confirm({
      title: t(work ? 'Withdraw this from public view?' : 'Withdraw your gallery from public view?'),
      description: t(work ? 'It comes down right away from the work page, your gallery and share previews on {domain}.' : 'It comes down right away from {domain}. Your approved works stay public.', { domain }),
      content: <Alert tone="warning" title={t('Saved copies can’t be erased')}>{t('An operator checks posts already on social media. We can’t delete copies other people saved.')}</Alert>,
      cancelLabel: t.ctx('Keep it', 'approval page'), confirmLabel: t('Withdraw'),
    }))) return;
    void run([() => actions.withdraw(id)], 'Withdrawn from public view');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(data.publicUrl); toast({ title: t('Link copied'), tone: 'success' }); } catch { toast({ title: t('Could not copy the link'), tone: 'danger' }); }
  };

  const takeOff = async (key: keyof Picks | 'snsUse' | 'coPost', local: () => void) => {
    const consent = key === 'snsUse' || key === 'coPost';
    setBusy(true);
    try {
      const r = await actions.narrow(approved!.id, [key]);
      if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
      local();
      toast({ title: t(consent ? 'Your consent is withdrawn' : 'Taken off the public page'), tone: 'success' });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : t('Could not save'), tone: 'danger' });
    } finally { setBusy(false); router.refresh(); }
  };
  const set = (key: keyof Picks) => (on: boolean) => {
    const local = () => setPicks((p) => ({ ...p, [key]: on }));
    if (!on && shared(key)) void takeOff(key, local);
    else local();
  };
  const setConsent = (key: 'snsUse' | 'coPost', save: (on: boolean) => void) => (on: boolean) => {
    if (!on && consented(key)) void takeOff(key, () => save(false));
    else save(on);
  };
  const work = `/studio/projects/${data.id}`;
  const title = data.title || t('Untitled work');

  return (
    <div className="lf-pset">
      <nav className="lf-pset__crumbs" aria-label={t('Breadcrumb')}>
        <Link href="/studio/projects">{t('Works')}</Link><ChevronRight size={14} aria-hidden />
        <Link href={work}>{title}</Link><ChevronRight size={14} aria-hidden />
        <span aria-current="page">{t.ctx('Visibility', 'approval page')}</span>
      </nav>
      {/* 휴대폰: ← 공개 설정 · 미리보기 */}
      <div className="lf-pset__mhead">
        <Link href={work} aria-label={t('Back to the work')} className="lf-iconlink"><ArrowLeft size={20} /></Link>
        <b>{t.ctx('Visibility', 'approval page')}</b>
        {available.published && <Link href={previewPath} aria-label={t.ctx('Preview as a visitor', 'approval page')} className="lf-iconlink"><Eye size={20} /></Link>}
      </div>
      <header className="lf-pset__head">
        <div className="lf-pset__titles">
          <div className="lf-pset__title">
            <h1><span className="lf-pset__wide">{t.ctx('Visibility', 'approval page')}</span><span className="lf-pset__narrow">{title}</span></h1>
            <Tag color={badge.color} dot>{t(badge.label)}</Tag>
          </div>
          <p className="lf-muted">{subtitle}</p>
        </div>
        {available.published && <span className="lf-pset__wide"><LinkButton href={previewPath} icon={<Eye size={16} />}>{t.ctx('Preview as a visitor', 'approval page')}</LinkButton></span>}
      </header>

      {!available.published && <Alert tone="info" title={t('Publish the work first')} actions={<LinkButton href={`${work}/publish`} size="sm">{t('Check and publish')}</LinkButton>}>{t('You can ask for approval after the work is published.')}</Alert>}
      {data.held && (data.gated
        ? <Alert tone="info" title={t('This work is on public hold')}>{t('After the open beta starts, you can make it public to everyone here.')}</Alert>
        : <Alert tone="warning" title={t('This work is on public hold')} actions={<Button size="sm" variant="secondary" disabled={hold.busy} onClick={() => void hold.release(data.id, { photos: available.photos.length, videos: available.videos.length, blocks: available.storyBlocks, viewer: available.viewer })}>{t('Make it public to everyone')}</Button>}>{t('It was published during the closed beta, so visitors see only what was approved.')}</Alert>)}
      {data.profileHeld && !data.gated && (
        <Alert tone="info" title={t('Your profile is on public hold')} actions={<Button size="sm" variant="secondary" disabled={hold.busy} onClick={() => void hold.release(null)}>{t('Make the whole profile public')}</Button>}>{t('Your gallery shows only what was approved during the closed beta.')}</Alert>
      )}
      {takenDown && <Alert tone="danger" title={t('An operator took this down')}>{t('Reason: {reason}', { reason: takenDown.rejectReason! })}</Alert>}
      {rejected && <Alert tone="danger" title={t('Your request was declined')}>{t('Reason: {reason}', { reason: rejected.rejectReason ?? '' })}</Alert>}
      {pending && <Alert tone="info" title={t('Waiting for a review')}>{t('Requested on {date}. We’ll send a notification with the result.', { date: t.date(pending.submittedAt, { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })}</Alert>}
      {status === 'approved' && <Alert tone="success" title={t('Public on {domain}', { domain })}>{t('Turning an item off takes it down right away. Turning one on needs a new review.')}</Alert>}
      {status === 'changed' && (
        <>
          <Alert tone="warning" title={t('Your changes aren’t public yet')}>{t('Visitors keep seeing the approved v{a}. Ask for another review to show v{b}.', { a: data.version, b: data.version + 1 })}</Alert>
          {live && next && (
            <div className="lf-pset__compare">
              <Version label={t('Public now · v{n}', { n: data.version })} view={live} />
              <Version label={t('Not public yet · v{n}', { n: data.version + 1 })} view={next} after />
            </div>
          )}
        </>
      )}

      <div className="lf-pset__cols">
        <div className="lf-pset__main">
          <section className="lf-pset__card" aria-labelledby="pset-items">
            <h2 id="pset-items">{t('What to show')}</h2>
            <p className="lf-caption">{t(pending ? approved ? 'Turning an item off takes it down right away. To turn more on, cancel the request.' : 'These are the items you requested. Cancel the request to change them.' : 'Only what you pick is public. At first, everything except the work is off.')}</p>
            <ul className="lf-pset__items">
              <Item label={t('The work')} help={t('Title, description and cover photo. Needed to make it public.')} checked disabled />
              <Item label={t.ctx('Creator name', 'approval item')} help={t('Shows the name “{name}”.', { name: available.author })} checked={picks.author} disabled={locked(picks.author)} onChange={set('author')} />
              <Item label={t.ctx('Artist gallery', 'approval item')} checked={gallery} disabled={busy || !!creator.pending || (!creator.approved && !!pending)} onChange={creator.approved ? () => void withdraw(creator.approved!, false) : setGallery}
                help={t(creator.approved ? 'Your gallery is public.' : creator.pending ? 'Your gallery is waiting for a review.' : 'Shows your name, introduction and external links. Other works need their own approval.')}>
                {creator.rejected && <Alert tone="danger" title={t('Your gallery request was declined')}>{t('Reason: {reason}', { reason: creator.rejected })}</Alert>}
                {creator.pending && <Button size="sm" variant="ghost" disabled={busy} onClick={() => cancel(creator.pending!)}>{t('Cancel the gallery request')}</Button>}
              </Item>
              <Item label={t.ctx('Photos and videos', 'approval item')} checked={picks.media} disabled={locked(picks.media, !hasMedia)} onChange={set('media')}
                help={hasMedia ? t('Photos: {photos} · Videos: {videos}. Location info is removed.', { photos: photoCount, videos: videoCount }) : t('There are no more photos or videos to show.')} />
              <Item label={t('Story')} checked={picks.story} disabled={locked(picks.story, !available.story)} onChange={set('story')}
                help={available.story ? t('Blocks: {n}. It doesn’t link to private photos or the build journal.', { n: available.storyBlocks }) : t('There is no published story to show.')} />
              <Item label={t('3D viewer')} checked={picks.viewer} disabled={locked(picks.viewer, !available.viewer)} onChange={set('viewer')}
                help={t(available.viewer ? 'Visitors can rotate and zoom the model.' : 'The 3D model isn’t ready to be shown.')}>
                {picks.viewer && <Alert tone="warning" title={t('Visitors can copy the 3D data')}>{t('The model data is sent to the visitor’s browser. If you don’t want that, turn it off and show only photos and videos.')}</Alert>}
              </Item>
            </ul>
            <p className="lf-caption lf-pset__never">{t('Source files (.io · .ldr), private memos, feedback you received and your email are never public.')}</p>
          </section>

          <section className="lf-pset__card" aria-labelledby="pset-sns">
            <h2 id="pset-sns">{t('Social media is a separate choice')}</h2>
            <p className="lf-caption">{t('Joining the closed beta doesn’t mean you agreed to promotion.')}</p>
            <Checkbox label={t('Lefa may feature it on its official social media')} checked={snsUse} disabled={locked(snsUse)} onChange={(e) => setConsent('snsUse', setSnsUse)(e.target.checked)} />
            <Checkbox label={t('I’ll join a collaborative post with Lefa')} checked={coPost} disabled={locked(coPost)} onChange={(e) => setConsent('coPost', setCoPost)(e.target.checked)} />
          </section>

          <section className="lf-pset__card" aria-labelledby="pset-address">
            <h2 id="pset-address">{t('Addresses')}</h2>
            <div className="lf-pset__address" data-testid="pset-preview-address">
              <div className="lf-pset__addrhead"><Lock size={16} aria-hidden /><h3>{t('Preview only you can see')}</h3>{data.gated && <Tag color="neutral" dot={false}>{t('Testers only')}</Tag>}</div>
              <div className="lf-pset__addrrow">
                <span className="lf-pset__url">{bare(previewUrl)}</span>
                {available.published && <a className="ult-button" data-variant="secondary" data-size="md" href={previewUrl} target="_blank" rel="noopener">
                  <span className="ult-button__label">{t('Open the preview')}</span><span className="ult-button__icon" aria-hidden><ArrowUpRight size={16} /></span></a>}
              </div>
              <p className="lf-caption">{t('Only you, signed in, can open it. It won’t open for anyone else.')}</p>
            </div>
            <div className="lf-pset__address" data-testid="pset-public-address">
              <div className="lf-pset__addrhead"><Globe size={16} aria-hidden /><h3>{t('Address you can share')}</h3></div>
              <div className="lf-pset__addrrow">
                <span className={approved ? 'lf-pset__url' : 'lf-pset__url lf-muted'}>{bare(data.publicUrl)}</span>
                <Button variant="secondary" leadingIcon={<Copy size={16} />} disabled={!approved} onClick={() => void copy()}>{t('Copy the address')}</Button>
              </div>
              <p className="lf-caption">{t(approved ? 'Anyone can open it. Use this address in Reels or your profile.' : 'It opens once approved. Nobody else can see it now.')}</p>
            </div>
          </section>

          {sendable && available.published && (
            <section className="lf-pset__card">
              <Checkbox label={t('I have the right to share these photos and this model')} checked={rights} onChange={(e) => setRights(e.target.checked)} />
            </section>
          )}
        </div>

        {shown && (
          <aside className="lf-pset__card lf-pset__aside" aria-labelledby="pset-look">
            <h2 id="pset-look">{t(approved ? 'What visitors see now' : 'How visitors will see it')}</h2>
            <Card view={shown} picks={approved ? picksOf(approved.selection) : picks} story={available.storyBlocks} videos={videoCount} t={t} />
            <p className="lf-caption">
              {!(approved ? creator.approved : gallery) && <>{t('The gallery is off, so there is no button to your creator page.')} </>}
              {data.gated && t('Comments, likes and parts lists don’t show during the closed beta.')}
            </p>
            {available.published && <LinkButton href={previewPath} icon={<Eye size={16} />} full>{t('Preview full screen')}</LinkButton>}
          </aside>
        )}
      </div>

      <div className="lf-pset__bar">
        {approved && <Button variant="ghost" leadingIcon={<EyeOff size={16} />} disabled={busy} onClick={() => void withdraw(approved.id, true)}>{t('Withdraw…')}</Button>}
        <span className="lf-grow" />
        {empty && sendWork && available.published && <span className="lf-caption">{t('Choose at least one photo, video, story, or 3D model to show.')}</span>}
        {!approved && !pending && !rejected && <LinkButton href={work}>{t.ctx('Do it later', 'approval page')}</LinkButton>}
        {rejected && !approved && <LinkButton href={work}>{t('Fix the work')}</LinkButton>}
        {pending && <Button variant="secondary" loading={busy} onClick={() => cancel(pending.id)}>{t('Cancel the request')}</Button>}
        {approved && <a className="ult-button" data-variant={sendable ? 'ghost' : 'secondary'} data-size="md" href={data.publicUrl} target="_blank" rel="noopener">
          <span className="ult-button__label">{t('Open the public page')}</span><span className="ult-button__icon" aria-hidden><ArrowUpRight size={16} /></span></a>}
        {sendable && available.published && (
          <Button variant="primary" loading={busy} disabled={!rights || (sendWork && empty)} leadingIcon={<Send size={16} />} onClick={submit}>
            {t(rejected ? 'Request again' : approved && sendWork ? 'Request a review of the changes' : 'Request to publish')}
          </Button>
        )}
      </div>
    </div>
  );
}

const hostOf = (url: string) => { try { return new URL(url).host; } catch { return 'lefa.pics'; } };
const bare = (url: string) => url.replace(/^https?:\/\//, '');

function Item({ label, help, checked, disabled, onChange, children }: { label: string; help: string; checked: boolean; disabled: boolean; onChange?: (on: boolean) => void; children?: ReactNode }) {
  return (
    <li className="lf-pset__item">
      <Checkbox label={<span className="lf-pset__label"><b>{label}</b><span className="lf-caption">{help}</span></span>} checked={checked} disabled={disabled} onChange={(e) => onChange?.(e.target.checked)} />
      {Children.toArray(children).length > 0 && <div className="lf-pset__more">{children}</div>}
    </li>
  );
}

function Version({ label, view, after }: { label: string; view: View; after?: boolean }) {
  return (
    <figure className="lf-pset__version" data-after={after || undefined} data-testid={after ? 'pset-next' : 'pset-live'}>
      <figcaption className="lf-caption">{label}</figcaption>
      {view.images[0] && <img src={view.images[0].url} alt="" />}
      <b>{view.title}</b>
      <p className="lf-caption">{view.description}</p>
    </figure>
  );
}

/** 방문자에게 보이는 카드 — 고르지 않은 것은 보이지 않는다 */
function Card({ view, picks, story, videos, t }: { view: View; picks: Picks; story: number; videos: number; t: T }) {
  const extra = [picks.story && story ? t.ctx('Story blocks: {n}', 'count', { n: story }) : '', picks.media && videos ? t('Videos: {n}', { n: videos }) : ''].filter(Boolean).join(' · ');
  return (
    <div className="lf-pset__preview" data-testid="pset-card">
      {view.images[0] && <img src={view.images[0].url} alt="" />}
      <div className="lf-pset__tags">
        {view.method && <Tag color="neutral" dot={false}>{t(view.method === 'physical' ? 'Physical build' : view.method === 'hybrid' ? 'Mixed build' : 'Digital build')}</Tag>}
        {picks.viewer && <Tag color="neutral" dot={false}>3D</Tag>}
      </div>
      <b>{view.title}</b>
      {picks.author && view.author && <span className="lf-pset__author"><Avatar size="sm" name={view.author.name} />{view.author.name}</span>}
      {extra && <span className="lf-caption">{extra}</span>}
    </div>
  );
}
