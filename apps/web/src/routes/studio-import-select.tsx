import { Check, Images, Play, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { saveSelection, startAi } from '@/actions/imports';
import { AiConsent } from '@/components/import/AiConsent';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { SelectionBar, StepHead, captionTitle, day } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Avatar, Button, Chip, EmptyState, Field, Input, NativeSelect, SearchInput, Tag } from '@/ui';
import { isLego } from '@api/lib/import/group';
import { shouldUnselect } from '@api/lib/ai/rules';
import type { ImportItemView } from '@api/lib/queries/imports';
import type { load } from '@api/loaders/studio-import-step';

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Select');

type Quick = 'all' | 'selected' | 'dup' | 'failed' | 'notlego' | 'unsure';
type Range = { from: string; to: string } | null;
const ymd = (iso: string) => iso.slice(0, 10);
/** 기간 (06-10): 원래 올린 날짜가 from~to 안 (양 끝 포함, 날짜가 없는 글은 빠진다) */
const inRange = (r: Range, takenAt: string | null) => !r || (!!takenAt && (!r.from || ymd(takenAt) >= r.from) && (!r.to || ymd(takenAt) <= r.to));

// IMP-06 가져올 게시물 고르기 (아직 프로젝트를 만들지 않는다)
export default function ImportSelect() {
  const { job, items, ai } = useLoaderData<typeof clientLoader>();
  const router = useRouter(); const t = useT();
  const [sel, setSel] = useState(() => new Set(items.filter((i) => i.selected && i.status === 'ok').map((i) => i.id)));
  const [q, setQ] = useState(''); const [lego, setLego] = useState(false); const [kind, setKind] = useState<'all' | 'photo' | 'video'>('all');
  const [sort, setSort] = useState<'new' | 'old'>('new'); const [quick, setQuick] = useState<Quick>('all');
  const [range, setRange] = useState<Range>(null);
  const years = useMemo(() => [...new Set(items.map((i) => i.takenAt?.slice(0, 4)).filter((y): y is string => !!y))].sort().reverse().slice(0, 6), [items]);
  const dated = useMemo(() => items.filter((i) => inRange(range, i.takenAt)), [items, range]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const ig = job.source === 'instagram';
  const word = ig ? 'post' : 'photo';
  const dups = dated.filter((i) => i.duplicateOf).length, failed = dated.filter((i) => i.status === 'failed').length;
  const allDups = items.filter((i) => i.duplicateOf).length, allFailed = items.filter((i) => i.status === 'failed').length;
  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const l = dated.filter((i) => (!qq || i.caption.toLowerCase().includes(qq)) && (!lego || isLego(i.caption)) && (kind === 'all' || i.media.some((m) => (kind === 'video') === m.video))
      && (quick === 'all' || (quick === 'selected' ? sel.has(i.id) : quick === 'dup' ? !!i.duplicateOf : quick === 'notlego' ? i.ai?.lego === false : quick === 'unsure' ? !!i.ai && i.ai.lego === null : i.status === 'failed')));
    return l.sort((a, b) => (sort === 'new' ? -1 : 1) * ((a.takenAt ?? '').localeCompare(b.takenAt ?? '') || 0));
  }, [dated, q, lego, kind, sort, quick, sel]);
  // AI로 거르기 (06-13): 동의하고 누를 때만, 지금 고른 글만 보낸다. 결과가 오면 확실히 레고가 아닌 글의 고르기를 푼다
  const [askAi, setAskAi] = useState(false);
  const aiState = job.stats.ai?.step === 'classify' ? job.stats.ai : null;
  const aiRunning = aiState?.status === 'running';
  const seenAt = useRef(aiState?.status === 'done' ? aiState.at : null);
  const [aiNote, setAiNote] = useState<{ unselected: number; unsure: number } | null>(null);
  useEffect(() => {
    if (aiState?.status !== 'done' || aiState.at === seenAt.current) return;
    seenAt.current = aiState.at;
    const off = items.filter((i) => sel.has(i.id) && shouldUnselect(i.ai)).map((i) => i.id);
    setSel((s) => { const n = new Set(s); off.forEach((id) => n.delete(id)); return n; });
    setAiNote({ unselected: off.length, unsure: items.filter((i) => sel.has(i.id) && i.ai && i.ai.lego === null).length });
  }, [aiState?.status, aiState?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  async function runAi() {
    setAskAi(false); setError(null); setAiNote(null);
    const r = await startAi(job.id, 'classify', [...sel]);
    if (r?.error) setError(r.error); else router.refresh();
  }
  const notLego = dated.filter((i) => i.ai?.lego === false).length, unsure = dated.filter((i) => i.ai && i.ai.lego === null).length;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const photos = items.filter((i) => sel.has(i.id)).reduce((n, i) => n + i.media.length, 0);
  async function next() {
    setBusy(true); setError(null);
    const r = await saveSelection(job.id, [...sel]);
    if (r?.error) { setError(r.error); setBusy(false); return; }
    router.push(`/studio/import/${job.id}/organize`);
  }
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={1} title={t('Select your creations')} sub={ig ? t('Pick the posts you want in Lefa. You’ll group them into projects next.') : t('Pick the photos you want in Lefa. You’ll group them into projects next.')}
        right={ai ? <Button size="sm" variant="secondary" leadingIcon={<Sparkles size={14} />} loading={aiRunning} disabled={!sel.size} onClick={() => setAskAi(true)}>{aiRunning ? t('Sorting with AI…') : items.some((i) => i.ai) ? t('Sort again with AI') : t('Sort with AI')}</Button> : undefined} />
      <RefreshWhile active={aiRunning} ms={1500} />
      <AiConsent step="classify" count={sel.size} word={word} open={askAi} onClose={() => setAskAi(false)} onConfirm={() => void runAi()} />
      {aiState?.status === 'failed' && <Alert tone="warning" title={t('AI suggestions aren’t available right now')}>{aiState.error && /set up|available|a lot today/.test(aiState.error) ? aiState.error : t('Keep going by hand — nothing is lost.')}</Alert>}
      {aiNote && <Alert tone="info" title={aiNote.unselected ? (aiNote.unselected === 1 ? t('AI marked {items} as not LEGO and unselected it', { items: t.plural(aiNote.unselected, word) }) : t('AI marked {items} as not LEGO and unselected them', { items: t.plural(aiNote.unselected, word) })) : ig ? t('AI didn’t find any posts that aren’t LEGO') : t('AI didn’t find any photos that aren’t LEGO')}>
        {[aiNote.unselected ? t('Select any of them to keep it.') : '', aiNote.unsure ? (aiNote.unsure === 1 ? t('{items} it wasn’t sure about is still selected.', { items: t.plural(aiNote.unsure, word) }) : t('{items} it wasn’t sure about are still selected.', { items: t.plural(aiNote.unsure, word) })) : '', ig ? t('AI only saw the captions and one photo of each post.') : t('AI only saw the captions and one photo of each photo.')].filter(Boolean).join(' ')}</Alert>}
      {job.error && <Alert tone="warning" title={t('Part of the file couldn’t be read')}>{job.error}</Alert>}
      {allFailed > 0 && <Alert tone="warning" title={t('{items} couldn’t be read', { items: t.plural(allFailed, word) })}>{t('Their photos are missing or in a format we can’t open. Continue with the {n} that worked.', { n: items.length - allFailed })}</Alert>}
      {allDups > 0 && <Alert tone="info" title={allDups === 1 ? t('{items} was imported before', { items: t.plural(allDups, word) }) : t('{items} were imported before', { items: t.plural(allDups, word) })}>{t('They’re unselected. Select them again to import a second copy.')}</Alert>}
      <div className="lf-row lf-row--wrap lf-im-toolbar" style={{ gap: 8 }}>
        <span className="lf-row" style={{ gap: 8 }}>{ig && <Avatar size="sm" name={job.stats.account ?? 'Instagram'} />}<b>{ig ? (job.stats.account ? `@${job.stats.account}` : t('Instagram archive')) : job.title}</b><span className="lf-caption">· {t.plural(items.length, word)}</span></span>
        <span className="lf-grow" />
        <SearchInput value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder={t('Search captions and #tags')} showHotkey={false} aria-label={t('Search')} style={{ width: 240 }} />
        <NativeSelect aria-label={t('LEGO filter')} value={lego ? 'lego' : 'all'} onChange={(e) => setLego(e.currentTarget.value === 'lego')}><option value="all">{t('All posts')}</option><option value="lego">{t('LEGO only')}</option></NativeSelect>
        <NativeSelect aria-label={t('Media')} value={kind} onChange={(e) => setKind(e.currentTarget.value as typeof kind)}><option value="all">{t('Photos and videos')}</option><option value="photo">{t('Photos')}</option><option value="video">{t('Videos')}</option></NativeSelect>
        <NativeSelect aria-label={t('Dates')} value={range ? 'custom' : 'any'} onChange={(e) => setRange(e.currentTarget.value === 'custom' ? { from: '', to: '' } : null)}><option value="any">{t('Any date')}</option><option value="custom">{t('Custom dates')}</option></NativeSelect>
        <NativeSelect aria-label={t('Sort')} value={sort} onChange={(e) => setSort(e.currentTarget.value as typeof sort)}><option value="new">{t('Newest first')}</option><option value="old">{t('Oldest first')}</option></NativeSelect>
      </div>
      {range && (
        <div className="lf-panel lf-row lf-row--wrap lf-im-range" style={{ gap: 12 }} role="group" aria-label={t('Date range')}>
          <div className="lf-im-range__date"><Field label={t('From')}><Input type="date" value={range.from} max={range.to || undefined} onChange={(e) => setRange({ ...range, from: e.currentTarget.value })} /></Field></div>
          <div className="lf-im-range__date"><Field label={t('To')}><Input type="date" value={range.to} min={range.from || undefined} onChange={(e) => setRange({ ...range, to: e.currentTarget.value })} /></Field></div>
          {years.length > 1 && <span className="lf-row" style={{ gap: 6 }}><span className="lf-caption">{t('Jump to')}</span>{years.map((y) => <Chip key={y} selected={range.from === `${y}-01-01` && range.to === `${y}-12-31`} onClick={() => setRange({ from: `${y}-01-01`, to: `${y}-12-31` })}>{y}</Chip>)}</span>}
          <span className="lf-grow" />
          <span className="lf-row" style={{ gap: 8 }}><span className="lf-caption">{t('{n} of {items} in these dates', { n: dated.length, items: t.plural(items.length, word) })}</span><Button size="sm" variant="ghost" onClick={() => setRange(null)}>{t('Clear dates')}</Button></span>
        </div>
      )}
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        {([['all', 'All', dated.length], ['selected', 'Selected', sel.size], ['notlego', 'Not LEGO', notLego], ['unsure', 'Unsure', unsure], ['dup', 'Already imported', dups], ['failed', 'Couldn’t read', failed]] as [Quick, string, number][]).filter(([k, , n]) => k === 'all' || k === 'selected' || n > 0).map(([k, l, n]) => <Chip key={k} selected={quick === k} onClick={() => setQuick(k)}>{t(l)} {n}</Chip>)}
        <span className="lf-grow" />
        <Button size="sm" variant="ghost" onClick={() => setSel(new Set(shown.filter((i) => i.status === 'ok').map((i) => i.id).concat([...sel])))}>{range || q || lego || kind !== 'all' ? t('Select all {n}', { n: shown.length }) : t('Select all')}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>{t('Clear')}</Button>
      </div>
      {shown.length === 0 ? <EmptyState title={ig ? t('No posts match') : t('No photos match')} description={t('Try another word or filter.')} /> : (
        <ul className="lf-im-grid">{shown.map((i) => <Card key={i.id} i={i} on={sel.has(i.id)} onToggle={() => toggle(i.id)} ig={ig} />)}</ul>
      )}
      {error && <Alert tone="danger" title={error} />}
      <SelectionBar left={t('{items} selected', { items: t.plural(sel.size, word) })} sub={`${t.plural(photos, 'photo')}${range && items.some((i) => sel.has(i.id) && !inRange(range, i.takenAt)) ? ` · ${t('selections outside these dates are kept')}` : ''}`}
        back={<LinkButton href="/studio/import" variant="ghost">{t('Save and exit')}</LinkButton>}
        next={<Button variant="primary" disabled={!sel.size} loading={busy} onClick={() => void next()}>{t('Continue')}</Button>} />
    </div>
  );
}

function Card({ i, on, onToggle, ig }: { i: ImportItemView; on: boolean; onToggle: () => void; ig: boolean }) {
  const bad = i.status !== 'ok'; const m = i.media[0]; const t = useT();
  return (
    <li className="lf-im-card" data-selected={on || undefined} data-dim={bad || !!i.duplicateOf || i.ai?.lego === false || undefined}>
      <button type="button" className="lf-im-card__thumb" aria-pressed={on} disabled={bad} onClick={onToggle} aria-label={on ? t('Deselect {title}', { title: captionTitle(i.caption, t) }) : t('Select {title}', { title: captionTitle(i.caption, t) })}>
        {m ? (m.video ? <video src={m.url} muted preload="metadata" /> : <img src={m.url} alt="" loading="lazy" />) : <span className="lf-im-card__empty" />}
        <span className="lf-im-check" aria-hidden>{on && <Check size={14} />}</span>
        {bad ? <span className="lf-im-card__badge"><Tag color="danger">{t('Couldn’t read')}</Tag></span>
          : i.duplicateOf ? <span className="lf-im-card__badge"><Tag color="neutral">{t('Already imported')}</Tag></span>
          : i.ai?.lego === false ? <span className="lf-im-card__badge"><Tag color="neutral">{t('Not LEGO · {pct}%', { pct: Math.round(i.ai.confidence * 100) })}</Tag></span>
          : i.ai && i.ai.lego === null ? <span className="lf-im-card__badge"><Tag color="warning">{t('Unsure')}</Tag></span>
          : i.media.length > 1 ? <span className="lf-im-count">{m?.video ? <Play size={12} /> : <Images size={12} />}{i.media.length}</span> : m?.video ? <span className="lf-im-count"><Play size={12} /></span> : null}
      </button>
      <b className="lf-clamp1">{ig ? captionTitle(i.caption, t) : i.caption}</b>
      <span className="lf-caption">{bad ? i.error ?? t('Couldn’t read') : `${day(t, i.takenAt)} · ${t.plural(i.media.length, i.media.some((x) => x.video) ? 'file' : 'photo')}`}{i.folder ? ` · ${i.folder}` : ''}</span>
    </li>
  );
}
