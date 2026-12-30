import { ArrowUpRight, ChevronRight, EyeOff } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { approve, externalDone, reject, takeDown } from '@/actions/publication-review';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { ModelStage } from '@/components/ModelStage';
import { shortDate, when } from '@/components/OpsBits';
import { PublicationTag } from '@/components/OpsPublicationBits';
import { StoryView } from '@/components/story/StoryView';
import { apiClientLoader } from '@/lib/api';
import { title } from '@/lib/meta';
import { useSiteHost } from '@/lib/root';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Dialog, Field, Radio, Tag, Textarea, useToast } from '@/ui';
import { toneFor } from '@api/lib/view';
import type { load } from '@api/loaders/ops-publication';

export const clientLoader = apiClientLoader<typeof load>('ops-publication');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Publication · Ops');

type Data = Awaited<ReturnType<typeof load>>;
const EVENT: Record<Data['events'][number]['kind'], string> = {
  sent: 'Sent for review', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled', withdrawn: 'Withdrawn', taken_down: 'Taken down', external_done: 'External posts removed',
};

// Ops › Publication 한 건 (OP05 · OP06): 방문자에게 보일 모습 · 동의한 것 · 승인 / 반려 / 노출 중단. 운영 화면은 영어만
export default function OpsPublication() {
  const d = useLoaderData<typeof clientLoader>();
  const { publication: p, owner, preview, creatorPreview } = d;
  const name = preview?.title ?? creatorPreview?.name ?? '';
  const handle = owner?.handle ? `@${owner.handle}` : owner?.name ?? 'the creator';
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <nav className="lf-cm-crumbs lf-row lf-caption" aria-label="Breadcrumb">
        <Link href="/ops/publications">Publication</Link><ChevronRight size={14} aria-hidden /><span>{name}</span><PublicationTag row={p} />
      </nav>
      <div className="lf-pubrev">
        <Preview key={p.id} d={d} />
        <Decide key={`d${p.id}${p.status}`} d={d} />
        <Agreed d={d} handle={handle} />
        <section className="lf-panel lf-pubrev__history" aria-labelledby="pub-history">
          <h2 id="pub-history" className="lf-h2">History</h2>
          <ul className="lf-ops-history">{d.events.map((e, i) => (
            <li key={i}><span>{EVENT[e.kind]} v{e.version}{e.who ? ` · ${e.who}` : ''}{e.reason ? ` · “${e.reason}”` : ''}</span><span className="lf-caption">{when(e.at)}</span></li>
          ))}</ul>
        </section>
      </div>
    </div>
  );
}

function Preview({ d }: { d: Data }) {
  const { publication: p, preview, creatorPreview, owner } = d;
  const [full, setFull] = useState(false);
  const cover = preview ? preview.images[0]?.url ?? preview.video?.poster : creatorPreview?.avatar;
  const author = preview ? preview.author?.name : creatorPreview?.name;
  return (
    <section className="lf-panel lf-pubrev__preview" aria-labelledby="pub-preview">
      <h2 id="pub-preview" className="lf-h2">Visitor preview · v{p.version}</h2>
      {cover && <img className="lf-pubrev__cover" src={cover} alt="" />}
      <div className="lf-row lf-row--wrap" style={{ gap: 6 }}>
        <Tag color="neutral">{p.kind === 'creator' ? 'Gallery' : preview?.viewer ? 'Digital build' : 'Photos'}</Tag>
        {preview?.viewer && <Tag color="neutral">3D</Tag>}
        {preview?.video && <Tag color="neutral">Video</Tag>}
      </div>
      <h3 className="lf-title" style={{ fontSize: 24 }}>{preview?.title ?? creatorPreview?.name}</h3>
      {author && preview && <div className="lf-row" style={{ gap: 8 }}><CreatorAvatar c={{ id: p.targetId, handle: owner?.handle ?? null, displayName: author, avatarUrl: null, tone: toneFor(p.targetId) }} size="xs" /><span>{author}</span></div>}
      <p className="lf-muted" style={{ whiteSpace: 'pre-line', fontSize: 14 }}>{preview?.description ?? creatorPreview?.bio}</p>
      {creatorPreview?.links.length ? <ul className="lf-ops-history">{creatorPreview.links.map((l) => <li key={l.url}><span>{l.label}</span><span className="lf-caption">{l.url}</span></li>)}</ul> : null}
      {preview && <Button variant="secondary" fullWidth trailingIcon={<ArrowUpRight size={16} />} onClick={() => setFull(true)}>Open full preview</Button>}
      {preview && (
        <Dialog open={full} onOpenChange={setFull} title={`Full preview · v${p.version}`} size="md" className="lf-pubrev__dialog" footer={<Button variant="ghost" onClick={() => setFull(false)}>Close</Button>}>
          <div className="lf-pubrev__full">
            {preview.images.map((i, n) => <figure key={i.url} style={{ margin: 0 }}><img src={i.url} alt={`Photo ${n + 1}`} />{i.credit && <figcaption className="lf-caption">{i.credit}</figcaption>}</figure>)}
            {preview.video && <video src={preview.video.url} poster={preview.video.poster ?? undefined} controls playsInline preload="metadata" aria-label="Video" />}
            {preview.story && <StoryView blocks={preview.story.blocks} files={preview.story.files} projectId={p.targetId} preview />}
            {preview.viewer && p.revisionId && <ModelStage revisionId={p.revisionId} base={preview.viewer.base} target={{ kind: 'project', id: p.targetId }} pins={[]} signedIn={false} canAnnotate={false} height={360} />}
          </div>
        </Dialog>
      )}
    </section>
  );
}

function Agreed({ d, handle }: { d: Data; handle: string }) {
  const { publication: p, preview, creatorPreview, gallery } = d;
  const c = p.consent as { snsUse?: boolean; coPost?: boolean; viewerCopy?: boolean; at?: string; version?: string };
  const items: [string, boolean][] = p.kind === 'creator'
    ? [['Gallery (name)', true], ['Bio', !!creatorPreview?.bio], ['Links', !!creatorPreview?.links.length], ['Profile photo', !!creatorPreview?.avatar], ['Official SNS post', !!c.snsUse], ['Co-post', !!c.coPost]]
    : [['Work (title, description, cover)', true], ['Creator name', !!preview?.author], ['Creator gallery', gallery], ['Photos and video', !!(preview?.images.length || preview?.video)], ['Story', !!preview?.story], ['3D viewer · copy warning shown', !!(preview?.viewer && c.viewerCopy)], ['Official SNS post', !!c.snsUse], ['Co-post', !!c.coPost]];
  return (
    <section className="lf-panel lf-pubrev__agreed" aria-labelledby="pub-agreed">
      <h2 id="pub-agreed" className="lf-h2">What they agreed to</h2>
      <table className="lf-pubrev__yes">
        <thead><tr><th scope="col">Item</th><th scope="col">Creator allowed</th></tr></thead>
        <tbody>{items.map(([label, yes]) => <tr key={label}><td>{label}</td><td><Tag color={yes ? 'success' : 'neutral'} dot>{yes ? 'Yes' : 'No'}</Tag></td></tr>)}</tbody>
      </table>
      <p className="lf-caption">Recorded {c.at ? when(c.at) : when(p.submittedAt)} · consent form {c.version ?? '—'} · asked by {handle}</p>
    </section>
  );
}

function Decide({ d }: { d: Data }) {
  const { publication: p, owner } = d;
  const host = useSiteHost();
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [choice, setChoice] = useState<'approve' | 'reject'>('approve'); const [reason, setReason] = useState(''); const [error, setError] = useState<string | null>(null);
  const run = (f: () => ReturnType<typeof approve>, done: string) => start(async () => {
    setError(null);
    const r = await f();
    if (r && 'ok' in r) { toast({ title: done, tone: 'success' }); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  const address = p.kind === 'creator' ? `${host}/@${owner?.handle ?? ''}` : `${host}/projects/${p.targetId}`;
  const external = p.externalActionAt && !p.externalDoneAt;
  const c = p.consent as { snsUse?: boolean; coPost?: boolean };
  return (
    <section className="lf-panel lf-pubrev__side" aria-labelledby="pub-decide">
      {p.status === 'pending' ? (
        <>
          <h2 id="pub-decide" className="lf-h2">Decide</h2>
          {error && <Alert tone="danger" title={error} />}
          <div className="lf-pubrev__radios" role="radiogroup" aria-labelledby="pub-decide">
            <Radio name="decision" label={`Approve v${p.version}`} checked={choice === 'approve'} onChange={() => setChoice('approve')} />
            <Radio name="decision" label="Reject with a reason" checked={choice === 'reject'} onChange={() => setChoice('reject')} />
          </div>
          {choice === 'reject' ? (
            <>
              <Field label="Reason (shown to the creator)" helper="Required when rejecting. Write it in the creator’s language."><Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              <Button variant="danger" size="lg" fullWidth loading={pending} disabled={!reason.trim()} onClick={() => run(() => reject(p.id, reason), 'Rejected')}>Reject and send reason</Button>
              <p className="lf-caption">{p.earlierLive ? 'The version approved earlier stays live.' : 'Rejecting keeps the work private.'}</p>
            </>
          ) : (
            <>
              <Button variant="primary" size="lg" fullWidth loading={pending} onClick={() => run(() => approve(p.id), 'Approved')}>Approve v{p.version}</Button>
              <p className="lf-caption">{p.earlierLive ? 'It replaces the version that is live now.' : 'It becomes visible to anyone right away.'}</p>
            </>
          )}
        </>
      ) : p.status === 'approved' ? (
        <>
          <h2 id="pub-decide" className="lf-h2">Live since {p.reviewedAt ? shortDate(p.reviewedAt) : '—'}</h2>
          <p className="lf-muted" style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{address} · v{p.version}</p>
          {(c.snsUse || c.coPost) && <Alert tone="warning" title="External posts need a manual step">This creator agreed to {c.coPost ? 'a co-post' : 'an official SNS post'}. Taking down here does not remove the Instagram post.</Alert>}
          {error && <Alert tone="danger" title={error} />}
          <Field label="Reason for taking down" helper="Required"><Textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Shown to the creator" /></Field>
          <Button variant="danger" size="lg" fullWidth leadingIcon={<EyeOff size={16} />} loading={pending} disabled={!reason.trim()} onClick={() => run(() => takeDown(p.id, reason), 'Taken down')}>Take down</Button>
          <p className="lf-caption">Removes it from the work page, gallery, search data, share preview and cached files.</p>
        </>
      ) : (
        <>
          <h2 id="pub-decide" className="lf-h2">Nothing to decide</h2>
          {p.rejectReason && <p className="lf-muted" style={{ fontSize: 14 }}>Reason: {p.rejectReason}</p>}
          {error && <Alert tone="danger" title={error} />}
        </>
      )}
      {external && (
        <>
          <Alert tone="warning" title="External posts still need to be removed">Delete the posts on our social accounts, then mark it done.</Alert>
          <Button variant="secondary" size="lg" fullWidth loading={pending} onClick={() => run(() => externalDone(p.id), 'Marked as done')}>Mark external posts removed</Button>
        </>
      )}
    </section>
  );
}
