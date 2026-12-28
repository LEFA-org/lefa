import { ArrowLeft, Plus, X } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { applyFounding } from '@/actions/founding';
import { CreatorAvatar } from '@/components/CreatorChip';
import { AtAGlance } from '@/components/Founding';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Chip, Dialog, Field, Input, Textarea } from '@/ui';
import { BUILD_KINDS, FOUNDING } from '@api/lib/founding-config';
import { toneFor } from '@api/lib/view';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import type { load } from '@api/loaders/founding-apply';

// /founding-creators/apply (S2 · Figma FND02 · FNDM02 · FND05): 신청서. 신청할 수 없으면 그 까닭(이미 신청 · 이미 Founding · 다시 신청할 날 전 · 마감 · 로그인 안 함)
export const clientLoader = apiClientLoader<typeof load>('founding-apply');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Apply · Founding Creators');

export default function FoundingApply() {
  const d = useLoaderData<typeof clientLoader>(); const t = useT();
  return (
    <main className="lf-page lf-fnd-page">
      <nav className="lf-crumbs lf-fnd-crumbs lf-fnd-crumbs--back" aria-label={t('Breadcrumb')}>
        <Link href="/founding-creators" className="lf-fnd-back" aria-label={t('Back to Founding Creators')}><ArrowLeft size={18} aria-hidden /></Link>
        <Link href="/founding-creators">{t('Founding Creators')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Apply')}</span>
      </nav>
      {'signedOut' in d ? <SignedOut /> : (
        <>
          <header className="lf-stack" style={{ gap: 4 }}>
            <h1 className="lf-title">{t('Apply as a Founding Creator')}</h1>
            <p className="lf-caption" style={{ fontSize: 14 }}>{t('Tell us who you are and where we can see your builds.')}</p>
          </header>
          <div className="lf-fnd-grid">
            {d.can.ok ? <ApplyForm me={d.me} works={d.works} /> : <CannotApply can={d.can} sentAt={d.sentAt} />}
            <AtAGlance />
          </div>
        </>
      )}
    </main>
  );
}

/** FND05 "Signed out · Apply" */
function SignedOut() {
  const t = useT();
  return (
    <section className="lf-panel lf-stack lf-fnd-narrow" style={{ gap: 12 }} aria-labelledby="fnd-login">
      <h1 id="fnd-login" className="lf-h2">{t('Log in to apply')}</h1>
      <p className="lf-caption" style={{ fontSize: 14 }}>{t('You need a free Lefa account. Your application uses your profile and works.')}</p>
      <div className="lf-row" style={{ gap: 8 }}>
        <LinkButton href="/login?next=/founding-creators/apply">{t('Log in')}</LinkButton>
        <LinkButton href="/signup?next=/founding-creators/apply" variant="primary">{t('Sign up free')}</LinkButton>
      </div>
    </section>
  );
}

type Data = Exclude<Awaited<ReturnType<typeof load>>, { signedOut: true }>;
/** FND05: 이미 신청 · 이미 Founding · 다시 신청할 날 전 · 마감 */
function CannotApply({ can, sentAt }: { can: Extract<Data['can'], { ok: false }>; sentAt: string | null }) {
  const t = useT();
  if (can.code === 'already_applied') return <section className="lf-panel lf-stack" style={{ gap: 12 }}><Alert tone="info" title={t('You’ve already applied')}>{sentAt ? t('You sent an application on {date} and it’s in review. One application per account.', { date: t.date(sentAt) }) : t('Your application is in review. One application per account.')}</Alert><div><LinkButton href="/founding-creators/application" size="sm">{t('See your application')}</LinkButton></div></section>;
  if (can.code === 'already_founding') return <section className="lf-panel lf-stack" style={{ gap: 12 }}><Alert tone="success" title={t('You’re already a Founding Creator')}>{t('Your benefits are on. See them in Settings › Benefits.')}</Alert><div><LinkButton href="/settings/benefits" size="sm">{t('Open Benefits')}</LinkButton></div></section>;
  if (can.code === 'too_soon') return <section className="lf-panel lf-stack" style={{ gap: 12 }}><Alert tone="info" title={t('Your application wasn’t accepted this time')}>{t('You can apply again after {date}.', { date: t.date(can.until!, { month: 'short', day: 'numeric', year: 'numeric' }) })}</Alert><div className="lf-row" style={{ gap: 8 }}><LinkButton href="/founding-creators/application" size="sm">{t('See your application')}</LinkButton><LinkButton href="/studio/projects/new" size="sm">{t('Publish a work')}</LinkButton></div></section>;
  return <section className="lf-panel lf-stack" style={{ gap: 12 }}><Alert tone="warning" title={t('Applications are closed for now')}>{t('This round is full. The benefits and conditions stay on this page.')}</Alert><div><LinkButton href="/founding-creators" size="sm">{t('Founding Creators')}</LinkButton></div></section>;
}

function ApplyForm({ me, works }: { me: Data['me']; works: Data['works'] }) {
  const t = useT(); const router = useRouter(); const [pending, start] = useTransition();
  const [builds, setBuilds] = useState<string[]>([]);
  const [links, setLinks] = useState<string[]>(['', '']);
  const [picked, setPicked] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [own, setOwn] = useState(false); const [read, setRead] = useState(false); const [news, setNews] = useState(false);
  const [error, setError] = useState<{ error: string; field?: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const toggle = (b: string) => setBuilds((x) => (x.includes(b) ? x.filter((y) => y !== b) : [...x, b]));
  const ready = builds.length > 0 && (links.some((l) => l.trim()) || picked.length > 0) && own && read;
  const send = () => start(async () => {
    const r = await applyFounding({ builds, links, workIds: picked, message, ownBuilds: own, readConditions: read, emailNews: news });
    if (r && 'ok' in r) { router.push('/founding-creators/application'); return; }
    setError(r ?? { error: t('Something went wrong.') }); top.current?.scrollIntoView({ block: 'nearest' });
    // 다른 사람이 · 다른 탭에서 먼저 보냈으면 그 상태 화면으로
    if (r && 'code' in r && r.code && r.code !== 'login') router.refresh();
  });
  const chosen = works.filter((w) => picked.includes(w.id));
  // 링크 오류는 몇 번째인지 넣어 번역한다
  const bad = (f: string) => (error?.field !== f ? undefined : f.startsWith('link-') ? t('Link {n} must start with https://.', { n: Number(f.slice(5)) + 1 }) : t(error.error));
  return (
    <section className="lf-panel lf-stack lf-fnd-form" style={{ gap: 20 }} aria-labelledby="fnd-form">
      <h2 id="fnd-form" className="lf-h2">{t('Your application')}</h2>
      <div ref={top}>{error && <Alert tone="danger" title={t('Couldn’t send your application')}>{bad(error.field ?? '') ?? t(error.error)} {t('Everything else you wrote is kept.')}</Alert>}</div>
      <div className="lf-fnd-me">
        <CreatorAvatar c={{ id: me.handle ?? me.name, handle: me.handle, displayName: me.name, avatarUrl: me.avatarUrl, tone: toneFor(me.handle ?? me.name) }} size="sm" />
        <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}><b>{me.name}</b>{me.handle && <span className="lf-caption">@{me.handle}</span>}</span>
        <LinkButton href={STUDIO_PORTFOLIO_PATH} variant="ghost" size="sm">{t('Edit profile')}</LinkButton>
      </div>
      <fieldset className="lf-fnd-fieldset">
        <legend className="lf-fnd-legend">{t('What do you build?')}</legend>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{BUILD_KINDS.map((b) => <Chip key={b} selected={builds.includes(b)} onClick={() => toggle(b)}>{t.ctx(b, 'build kind')}</Chip>)}</div>
        {bad('builds') && <p className="lf-fnd-error">{bad('builds')}</p>}
      </fieldset>
      <fieldset className="lf-fnd-fieldset">
        <legend className="lf-fnd-legend">{t('Where can we see your builds?')}</legend>
        <p className="lf-caption">{t('At least one link or one public work on Lefa.')}</p>
        {links.map((l, i) => (
          <Field key={i} label={t('Link {n}', { n: i + 1 })} error={bad(`link-${i}`)}>
            <Input type="url" inputMode="url" value={l} placeholder="https://" maxLength={500} onChange={(e) => setLinks((x) => x.map((y, j) => (j === i ? e.target.value : y)))} />
          </Field>
        ))}
        {links.length < FOUNDING.maxLinks && <div><Button variant="ghost" size="sm" leadingIcon={<Plus size={14} />} onClick={() => setLinks((x) => [...x, ''])}>{t('Add a link')}</Button></div>}
      </fieldset>
      <div className="lf-stack" style={{ gap: 8 }}>
        <div className="lf-row lf-row--between"><span className="lf-fnd-legend">{t('Works on Lefa · optional')}</span>{works.length > 0 && <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>{t('Pick works')}</Button>}</div>
        {works.length === 0 && <p className="lf-caption">{t('Works you publish on Lefa show up here.')}</p>}
        {chosen.length > 0 && <ul className="lf-fnd-works">{chosen.map((w) => (
          <li key={w.id}>{w.coverUrl ? <img src={w.coverUrl} alt="" /> : <span className="lf-fnd-works__ph" aria-hidden />}<span className="lf-clamp1">{w.title}</span>
            <button type="button" className="lf-fnd-works__x" aria-label={t('Remove {title}', { title: w.title })} onClick={() => setPicked((x) => x.filter((y) => y !== w.id))}><X size={14} aria-hidden /></button></li>
        ))}</ul>}
      </div>
      <Field label={t('What would you like Lefa to do for you?')} optional><Textarea rows={4} maxLength={FOUNDING.maxMessage} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
      <div className="lf-stack" style={{ gap: 10 }}>
        <Checkbox label={t('I build these myself, or have the right to share them.')} checked={own} onChange={(e) => setOwn(e.target.checked)} />
        <Checkbox label={t('I’ve read the benefits and conditions.')} checked={read} onChange={(e) => setRead(e.target.checked)} />
        <Checkbox label={t('Email me news about Founding Creators.')} checked={news} onChange={(e) => setNews(e.target.checked)} />
      </div>
      <div className="lf-fnd-foot">
        <p className="lf-caption">{t('You can apply once. We answer by email and in Notifications.')}</p>
        <div className="lf-row" style={{ gap: 8 }}>
          <LinkButton href="/founding-creators" variant="ghost">{t('Cancel')}</LinkButton>
          <Button variant="primary" disabled={!ready} loading={pending} onClick={send}>{t('Send application')}</Button>
        </div>
      </div>
      <Dialog open={picking} onOpenChange={setPicking} title={t('Pick works')} description={t('Up to {n} of your public works.', { n: FOUNDING.maxWorks })} footer={<Button variant="primary" onClick={() => setPicking(false)}>{t('Done')}</Button>}>
        <ul className="lf-fnd-pick">{works.map((w) => {
          const on = picked.includes(w.id);
          return <li key={w.id}><Checkbox label={w.title} checked={on} disabled={!on && picked.length >= FOUNDING.maxWorks} onChange={() => setPicked((x) => (on ? x.filter((y) => y !== w.id) : [...x, w.id]))} /></li>;
        })}</ul>
      </Dialog>
    </section>
  );
}
