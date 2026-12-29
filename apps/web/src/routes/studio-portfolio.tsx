import { AlertTriangle, ArrowLeft, ChevronRight, Eye, ImagePlus, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { Button, Field, IconButton, Input, NativeSelect, Textarea, useToast } from 'ultima-ds';
import { saveProfile, type SettingsState } from '@/actions/settings';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { countryOptions } from '@/components/SettingsForms';
import { shareLink } from '@/components/ShareButton';
import { GalleryEditor } from '@/components/studio/GalleryEditor';
import { FeaturedEditor, LinksEditor, PortfolioPreview, WorksOrder, type LinkRow } from '@/components/studio/Portfolio';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { flagOf } from '@api/lib/countries';
import { checkLinkUrl } from '@api/lib/link-policy';
import { profileHref } from '@api/lib/view';
import type { load } from '@api/loaders/studio-portfolio';
import '@/styles/rd-pages.css';

export const clientLoader = apiClientLoader<typeof load>('studio-portfolio');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = ({ matches }: { matches: ({ id: string; loaderData?: unknown } | undefined)[] }) =>
  studioTitle((matches[0]?.loaderData as { creatorSpace?: boolean } | undefined)?.creatorSpace ? 'Artist gallery' : 'Portfolio');

type Data = Awaited<ReturnType<typeof load>>;
type Draft = { displayName: string; handle: string; bio: string; country: string; links: LinkRow[]; featured: string[]; worksSort: 'recent' | 'custom'; worksOrder: string[] };

/**
 * 작품 순서: 공개 작품 전부를 들고 있고, 목록에는 고정하지 않은 것만 보인다 (고정을 풀면 제자리로 돌아온다).
 * 처음 모습은 공개 프로필과 같게 순서에 없는 것(새 작품)이 앞에, 그 뒤로 정한 순서, 고정한 것은 끝에
 */
function initialOrder(d: Data): string[] {
  const pub = d.works.filter((w) => w.state === 'public').map((w) => w.id);
  const rest = pub.filter((id) => !d.profile.featured.includes(id));
  const placed = d.profile.worksOrder.filter((id) => rest.includes(id));
  return [...rest.filter((id) => !placed.includes(id)), ...placed, ...pub.filter((id) => d.profile.featured.includes(id))];
}

function draftOf(d: Data): Draft {
  return {
    displayName: d.profile.displayName, handle: d.profile.handle ?? '', bio: d.profile.bio, country: d.profile.country ?? '',
    links: d.profile.links.map((l, i) => ({ ...l, key: i })), featured: d.profile.featured,
    worksSort: d.profile.worksSort, worksOrder: initialOrder(d),
  };
}

/** 고른 이미지 파일과 그 미리보기 주소 */
function useImageFile() {
  const [file, setFile] = useState<File | null>(null);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return { file, url, setFile };
}

const SECTION_OF: [keyof Draft, string][] = [['displayName', 'Profile'], ['handle', 'Profile'], ['bio', 'Profile'], ['country', 'Profile'], ['links', 'Links'], ['featured', 'Featured works'], ['worksSort', 'Order of works'], ['worksOrder', 'Order of works']];

/**
 * Studio › Portfolio (Figma PF01 · PF02 · PFM01 · PFM02): 공개 프로필에 보이는 것을 한 화면에서 고치고 한 번에 저장한다 (actions/settings의 saveProfile).
 * 오른쪽(휴대폰은 위) 미리보기는 저장하기 전의 값으로 공개 프로필 머리를 그린다. 휴대폰에서는 링크 · 대표 작품을 다음 화면("Links and featured")으로 나눈다
 */
export default function StudioPortfolioPage() {
  const d = useLoaderData<typeof clientLoader>();
  if (!d.space) return <StudioPortfolio d={d} />;
  // 전시관 (CREATOR_SPACE_ENABLED): 예전 화면의 칸들은 '작가 소개' 안에 그대로. 게시한 뒤에는 고정한 작품 대신 전시관의 대표작을 쓴다
  return <GalleryEditor d={d} space={d.space} profile={<StudioPortfolio d={d} embedded pinned={!d.space.published} />} />;
}

function StudioPortfolio({ d, embedded, pinned = true }: { d: Data; embedded?: boolean; pinned?: boolean }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [saved, setSaved] = useState(() => draftOf(d));
  const [draft, setDraft] = useState(saved);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const keys = useRef(d.profile.links.length);
  const avatar = useImageFile(); const cover = useImageFile();
  const avatarInput = useRef<HTMLInputElement>(null); const coverInput = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<'main' | 'links'>('main');
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState<string | null>(null); // 저장하지 못한 이유 (WE06) — 고치던 값은 그대로, 막대에서 다시 해 본다
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((x) => ({ ...x, [k]: v }));

  const changed = [...new Set([...SECTION_OF.filter(([k]) => JSON.stringify(draft[k]) !== JSON.stringify(saved[k])).map(([, s]) => s), ...(avatar.file || cover.file ? ['Profile'] : [])])];
  const dirty = changed.length > 0;
  const guard = useUnsavedGuard(dirty);

  const works = d.works;
  const byId = new Map(works.map((w) => [w.id, w]));
  const order = draft.worksOrder.filter((id) => !draft.featured.includes(id));
  const validLinks = draft.links.flatMap((l) => { const c = checkLinkUrl(l.url); return c.ok ? [{ kind: l.kind, label: l.label.trim() || c.host.replace(/^www\./, ''), url: c.url }] : []; });
  const handle = draft.handle.trim().replace(/^@/, '');
  const publicPath = profileHref({ id: d.me.id, handle: saved.handle || null });
  const host = typeof location === 'undefined' ? 'lefa.pics' : location.host;

  const discard = () => { setDraft(saved); setErrors({}); setFailed(null); avatar.setFile(null); cover.setFile(null); };
  const save = () => {
    if (!draft.displayName.trim()) { toast({ title: t('Enter your name.'), tone: 'danger' }); setView('main'); return; }
    const bad: Record<number, string> = {};
    for (const l of draft.links) { if (!l.url.trim() && !l.label.trim()) continue; const c = checkLinkUrl(l.url); if (!c.ok) bad[l.key] = c.error; }
    if (Object.keys(bad).length) { setErrors(bad); setView('links'); toast({ title: t('Fix the highlighted links first.'), tone: 'danger' }); return; }
    const f = new FormData();
    f.set('displayName', draft.displayName); f.set('handle', handle); f.set('bio', draft.bio); f.set('country', draft.country);
    f.set('linksSent', '1');
    for (const l of draft.links) { f.append('linkKind', l.kind); f.append('linkLabel', l.label); f.append('linkUrl', l.url); }
    if (avatar.file) f.set('avatar', avatar.file);
    if (cover.file) f.set('cover', cover.file);
    f.set('featuredSent', '1'); for (const id of draft.featured) f.append('featured', id);
    f.set('worksSent', '1'); f.set('worksSort', draft.worksSort); for (const id of order) f.append('worksOrder', id);
    guard.markSaving();
    start(async () => {
      const r: SettingsState = await saveProfile(undefined, f).catch(() => ({ error: 'Couldn’t save. Check your connection and try again.' }));
      guard.done();
      if (!r?.ok) { const why = r?.error ?? 'Couldn’t save. Check your connection and try again.'; setFailed(why); toast({ title: t(why), tone: 'danger' }); return; }
      setFailed(null);
      const next = { ...draft, handle };
      setSaved(next); setDraft(next); avatar.setFile(null); cover.setFile(null);
      toast({ title: t('Portfolio saved'), tone: 'success' });
      router.refresh();
    });
  };

  const preview = (
    <PortfolioPreview me={d.me} name={draft.displayName} handle={handle} country={draft.country} bio={draft.bio}
      avatarUrl={avatar.url ?? d.profile.avatarUrl} banner={cover.url ?? d.profile.banner} links={validLinks}
      featured={draft.featured.map((id) => byId.get(id)).filter((w) => !!w)}
      bannerLabel={cover.url ?? d.profile.coverUrl ? t('Replace banner') : t('Add banner')} onBanner={() => coverInput.current?.click()} onAvatar={() => avatarInput.current?.click()} />
  );

  return (
    <div className="lf-pf" data-view={view} data-embedded={embedded || undefined}>
      {/* 휴대폰 머리 (PFM01 · PFM02) */}
      <div className="lf-pf-mhead">
        {view === 'links'
          ? <IconButton variant="ghost" size="md" icon={<ArrowLeft size={20} />} aria-label={t('Back to Portfolio')} onClick={() => setView('main')} />
          : !embedded && <Link href="/studio" className="lf-pf-mhead__back" aria-label={t('Back to Studio')}><ArrowLeft size={20} /></Link>}
        <h1 className="lf-pf-mhead__title" hidden={embedded && view !== 'links'}>{view === 'links' ? t('Links and featured works') : t('Portfolio')}</h1>
        {!embedded && <Link href={publicPath} className="lf-pf-mhead__eye" aria-label={t('View public page')}><Eye size={20} /></Link>}
      </div>
      {!embedded && <header className="lf-row lf-row--between lf-row--wrap lf-pf-head" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Portfolio')}</h1>
          <span className="lf-caption">{t('Your public page · {url}', { url: `${host}${publicPath}` })}</span>
        </div>
        <div className="lf-row" style={{ gap: 8 }}>
          <Link href={publicPath} className="ult-button" data-variant="secondary" data-size="md"><span className="ult-button__icon" aria-hidden><Eye size={16} /></span><span className="ult-button__label">{t('View public page')}</span></Link>
          <Button variant="secondary" leadingIcon={<Share2 size={16} />} onClick={() => shareLink(publicPath, toast)}>{t('Share portfolio')}</Button>
        </div>
      </header>}

      <div className="lf-pf-grid">
        <aside className="lf-pf-side" data-pf-view="main">
          <h2 className="lf-pf-card__title lf-hide-mobile">{t('Public preview')}</h2>
          {preview}
          <p className="lf-caption lf-hide-mobile">{t('This is what visitors see at the top of your page.')}</p>
        </aside>

        <div className="lf-stack lf-pf-main" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-pf-card" aria-labelledby="pf-profile" data-pf-view="main">
            <h2 id="pf-profile" className="lf-pf-card__title">{t('Profile')}</h2>
            <div className="lf-pf-banner lf-rd-desk" data-empty={!(cover.url ?? d.profile.coverUrl) || undefined}>
              {(cover.url ?? d.profile.coverUrl) && <img src={cover.url ?? d.profile.coverUrl!} alt="" />}
              <Button size="sm" variant="secondary" className="lf-pf-banner__btn" leadingIcon={<ImagePlus size={14} />} onClick={() => coverInput.current?.click()}>{cover.url ?? d.profile.coverUrl ? t('Replace banner') : t('Add banner')}</Button>
              <input ref={coverInput} type="file" accept="image/jpeg,image/png,image/webp" className="lf-visually-hidden" aria-label={t('Banner image')} tabIndex={-1} onChange={(e) => cover.setFile(e.target.files?.[0] ?? null)} />
            </div>
            <p className="lf-caption lf-rd-desk">{t('Shown across the top of your profile. 1600 × 400 works best.')}</p>
            <div className="lf-row lf-rd-desk" style={{ gap: 12 }}>
              <CreatorAvatar c={{ id: d.me.id, tone: d.me.tone, handle: handle || null, displayName: draft.displayName || '?', avatarUrl: avatar.url ?? d.profile.avatarUrl }} size="lg" />
              <Button size="sm" variant="secondary" onClick={() => avatarInput.current?.click()}>{t('Change photo')}</Button>
              <input ref={avatarInput} type="file" accept="image/jpeg,image/png,image/webp" className="lf-visually-hidden" aria-label={t('Profile photo')} tabIndex={-1} onChange={(e) => avatar.setFile(e.target.files?.[0] ?? null)} />
            </div>
            <div className="lf-pf-two">
              <Field label={t('Name')} required><Input value={draft.displayName} maxLength={60} onChange={(e) => set('displayName', e.currentTarget.value)} /></Field>
              <Field label={t('Handle')}><Input value={draft.handle} maxLength={30} placeholder="yourname" leadingIcon={<span aria-hidden>@</span>} autoCapitalize="none" spellCheck={false} onChange={(e) => set('handle', e.currentTarget.value.replace(/^@/, ''))} /></Field>
            </div>
            <Field label={t('Bio')} optional><Textarea value={draft.bio} rows={3} maxLength={300} onChange={(e) => set('bio', e.currentTarget.value)} /></Field>
            <div className="lf-pf-two">
              <Field label={t('Country or region')} optional>
                <NativeSelect value={draft.country} onChange={(e) => set('country', e.currentTarget.value)}>
                  <option value="">{t('Don’t show')}</option>
                  {countryOptions(t.locale).map(([code, name]) => <option key={code} value={code}>{flagOf(code)} {name}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <p className="lf-caption lf-pf-account">{t('Email, password, language and privacy are in Settings.')} <Link href="/settings/account" className="lf-link">{t('Account & privacy')}</Link></p>
          </section>

          {/* 휴대폰: 링크 · 대표 작품은 다음 화면 */}
          <button type="button" className="lf-pf-next" data-pf-view="main" onClick={() => { setView('links'); scrollTo({ top: 0 }); }}>
            <span className="lf-stack" style={{ gap: 2, alignItems: 'flex-start' }}><b>{t('Links and featured works')}</b><span className="lf-caption">{t('{links} links · {featured} featured', { links: draft.links.length, featured: draft.featured.length })}</span></span>
            <ChevronRight size={18} aria-hidden />
          </button>

          <LinksEditor rows={draft.links} onChange={(r) => set('links', r)} errors={errors} onErrors={setErrors} nextKey={() => keys.current++} />
          {pinned && <FeaturedEditor works={works} featured={draft.featured} onChange={(ids) => set('featured', ids)} />}
          <WorksOrder works={works} sort={draft.worksSort} onSort={(s) => set('worksSort', s)} order={order} onOrder={(ids) => set('worksOrder', [...ids, ...draft.worksOrder.filter((id) => draft.featured.includes(id))])} />
        </div>
      </div>

      <div className="lf-pf-bar" role="region" aria-label={t('Save portfolio')}>
        {failed && dirty ? <span className="lf-pf-bar__state lf-se__savefail" data-failed role="alert"><AlertTriangle size={16} aria-hidden />{t('Couldn’t save')} · {t(failed)} <button type="button" className="lf-link" onClick={save}>{t('Retry')}</button></span>
          : <span className="lf-pf-bar__state" role="status">{dirty && <><span className="lf-pf-bar__dot" aria-hidden />{t('Unsaved changes · {what}', { what: changed.map((s) => t(s)).join(', ') })}</>}</span>}
        <Button variant="ghost" onClick={discard} disabled={!dirty || pending}>{t('Discard')}</Button>
        <Button variant="primary" onClick={save} loading={pending} disabled={!dirty}>{t('Save changes')}</Button>
      </div>
      {guard.dialog}
    </div>
  );
}
