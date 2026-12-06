import { Blocks, Camera, Globe, Link2, Play } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { importLink, previewLink, type LinkPreview } from '@/actions/imports';
import { SelectionBar } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Field, Input, NativeSelect, Radio, Tag } from '@/ui';
import type { load } from '@api/loaders/studio-import-link';

export const clientLoader = apiClientLoader<typeof load>('studio-import-link');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Link one post');

const WORKS: [typeof Play, string, string][] = [
  [Play, 'YouTube · Vimeo', 'Play on your work page'], [Camera, 'Instagram · Flickr', 'Shown as a link to the post'],
  [Blocks, 'Rebrickable', 'Shown as a link to the MOC. You can add its parts list from a CSV file.'], [Globe, 'Other pages', 'Shown as a link with the page title'],
];

// IMP-15 링크 하나 (06-22, WORKS의 문장은 그릴 때 t()로): 링크만 남긴다 — 새 초안이나 내 작품의 출처로. 사진 · 영상은 복제하지 않는다
export default function ImportLink() {
  const { target, projects } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT();
  const [raw, setRaw] = useState(''); const [link, setLink] = useState<LinkPreview | null>(null);
  const [mode, setMode] = useState<'new' | 'existing'>(target || projects.length ? 'existing' : 'new');
  const [projectId, setProjectId] = useState(target?.id ?? projects[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [checking, startCheck] = useTransition(); const [saving, startSave] = useTransition();
  const check = () => startCheck(async () => {
    setError(null); setLink(null);
    const r = await previewLink(raw);
    if (r.error) setError(r.error); else setLink(r.link!);
  });
  const save = () => startSave(async () => {
    if (!link) return;
    const r = await importLink(link.url, mode === 'existing' ? projectId : null);
    if (r?.error) { setError(r.error); return; }
    router.push(`/studio/projects/${r!.id}`);
  });
  const dest = mode === 'existing' ? projects.find((p) => p.id === projectId)?.title : null;
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <header className="lf-stack" style={{ gap: 6 }}>
        <nav className="lf-caption" aria-label={t('Breadcrumb')}><a href="/studio/import">{t('Import')}</a> › {t('New import')}</nav>
        <h1 className="lf-title">{t('Link one post')}</h1>
        <p className="lf-caption">{t('Paste a link to an Instagram post, a video or a page about your build. We keep the link — nothing is copied.')}</p>
      </header>
      <div className="lf-im-cols" style={{ gap: 24 }}>
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <form className="lf-row" style={{ gap: 8, alignItems: 'flex-start' }} onSubmit={(e) => { e.preventDefault(); check(); }}>
            <div className="lf-grow" style={{ minWidth: 0 }}>
              <Field label={t('Link')} error={error ?? undefined}><Input type="url" inputMode="url" value={raw} autoFocus placeholder={t('https://youtu.be/… or instagram.com/p/…')} leadingIcon={<Link2 size={16} />}
                onChange={(e) => { setRaw(e.currentTarget.value); setLink(null); setError(null); }} /></Field>
            </div>
            <Button type="submit" variant="secondary" loading={checking} disabled={!raw.trim()} style={{ marginTop: 22 }}>{t('Check link')}</Button>
          </form>
          {link && (
            <section className="lf-panel lf-stack lf-im-linkpv" style={{ gap: 10 }} aria-label={t('Link preview')}>
              <div className="lf-row" style={{ gap: 12, flexWrap: 'nowrap' }}>
                <span className="lf-im-linkpv__icon" aria-hidden>{link.video ? <Play size={20} /> : link.site === 'Instagram' ? <Camera size={20} /> : link.site === 'Rebrickable' ? <Blocks size={20} /> : <Globe size={20} />}</span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <b className="lf-clamp1">{link.title || link.url.replace(/^https?:\/\/(www\.)?/, '')}</b>
                  <span className="lf-caption lf-clamp1">{link.site} · {link.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
                </span>
                <Tag color={link.video ? 'info' : 'neutral'}>{link.video ? t('Plays on Lefa') : t('Link only')}</Tag>
              </div>
              <span className="lf-caption">{link.video ? t('The video stays on {site}. Lefa shows {site}’s player on your work page.', { site: link.site }) : t('Lefa shows this as a link. Photos stay where they are.')}</span>
            </section>
          )}
          {link?.site === 'Rebrickable' && (
            <Alert tone="info" title={t('Want its parts too?')}>
              <div className="lf-stack" style={{ gap: 10, alignItems: 'flex-start' }}>
                <span>{t('Rebrickable doesn’t share MOC details with other sites, so Lefa keeps only the link. On the MOC’s page, download its parts list as a CSV, then import it in My parts — Lefa shows what you have and what’s missing.')}</span>
                <LinkButton href="/library" variant="secondary" size="sm">{t('Open My parts')}</LinkButton>
              </div>
            </Alert>
          )}
          <section className="lf-panel lf-stack" style={{ gap: 12, padding: 16 }} aria-label={t('Where should it go?')}>
            <b>{t('Where should it go?')}</b>
            <div role="radiogroup" aria-label={t('Where should it go?')} className="lf-stack" style={{ gap: 8 }}>
              <Radio name="dest" checked={mode === 'new'} onChange={() => setMode('new')} label={t('Start a new work draft')} />
              <Radio name="dest" checked={mode === 'existing'} disabled={!projects.length} onChange={() => setMode('existing')} label={t('Add to one of my works')} />
            </div>
            {mode === 'existing' && projects.length > 0 && (
              <NativeSelect aria-label={t('Work')} value={projectId} onChange={(e) => setProjectId(e.currentTarget.value)}>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</NativeSelect>
            )}
            {mode === 'new' && <span className="lf-caption">{t('The draft is named after the linked page. Add photos and details in Studio.')}</span>}
          </section>
        </div>
        <aside className="lf-panel lf-stack" style={{ gap: 12, padding: 20, alignSelf: 'start' }} aria-label={t('How links show up')}>
          <b>{t('How links show up')}</b>
          {WORKS.map(([Icon, k, s]) => <div key={k} className="lf-row" style={{ gap: 10, alignItems: 'flex-start', flexWrap: 'nowrap' }}><Icon size={16} className="lf-muted" style={{ marginTop: 2 }} /><span className="lf-stack" style={{ gap: 2 }}><span style={{ fontSize: 14 }}>{t(k)}</span><span className="lf-caption">{t(s)}</span></span></div>)}
          <span className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('To bring photos over, upload your Instagram archive or the photo files instead.')}</span>
        </aside>
      </div>
      <SelectionBar left={link ? (dest ? t('Adds to {title}', { title: dest }) : t('New work draft')) : t('Paste a link first')} sub={t('Link only · nothing is copied')}
        back={<LinkButton href={target ? `/studio/import/new?project=${target.id}` : '/studio/import/new'} variant="ghost">{t('Back')}</LinkButton>}
        next={<Button variant="primary" disabled={!link || (mode === 'existing' && !projectId)} loading={saving} onClick={save}>{t('Add link')}</Button>} />
    </div>
  );
}
