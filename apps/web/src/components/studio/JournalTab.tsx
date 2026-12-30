import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Box, Check, CloudCheck, Clapperboard, LayoutList, Lock, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Alert, Button, Dialog, IconButton, Input, NativeSelect, SegmentedControl, Tag, Textarea, useToast } from 'ultima-ds';
import * as api from '@/actions/journal';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { agoText } from '@/components/studio/Bits';
import { loadUrl } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { badgeOf, JOURNAL_KEYS, JOURNAL_LIMITS, JOURNAL_STAGE_LABEL, sortEntries, type JournalEntryView, type JournalFields } from '@api/lib/journal-config';
import type { JournalFile, JournalView } from '@api/lib/journal';
import { entryHref } from '@api/lib/media-entry-config';
import { STORY_AUTOSAVE_MS, STORY_LIMITS } from '@api/lib/story-config';
import { decode, type Envelope } from '@api/wire';
import '@/styles/journal.css';

// 작품 편집기의 "제작 일지" 탭 (J01). 주인만 보는 기록 — 넓으면 목록 | 기록 작성, 휴대폰은 목록에서 하나를 열어 쓴다.
// 고친 뒤 2초 멈추면 저장한다 (version이 같을 때만). 본문에 넣기 · 영상에는 발췌와 고른 사진만 넘어간다
const BADGE = { private: ['neutral', 'Private'], public: ['success', 'Has a public excerpt'], check: ['warning', 'Check the excerpt'] } as const;
const stageLabel = (t: T, s: JournalEntryView['stage']) => { const l = JOURNAL_STAGE_LABEL.find(([k]) => k === s)?.[1]; return l ? t(l) : ''; };
const day = (t: T, iso: string) => t.date(`${iso.slice(0, 10)}T00:00:00Z`, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const nameOf = (t: T, e: Pick<JournalEntryView, 'title'>) => e.title.trim() || t('Untitled entry');

function Thumb({ file, className = '' }: { file: JournalFile | undefined; className?: string }) {
  return (
    <span className={`lf-jn__thumb ${className}`}>
      {file && (file.video ? <video src={file.url} muted playsInline preload="metadata" /> : <img src={file.url} alt="" loading="lazy" />)}
    </span>
  );
}

export function JournalTab({ workId }: { workId: string }) {
  const sp = useSearchParams();
  // 탭 패널은 늘 그려져 있다 — 이 탭을 열 때 읽는다
  return sp.get('tab') === 'journal' ? <Journal workId={workId} /> : null;
}

function Journal({ workId }: { workId: string }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const confirm = useConfirm(); const mediaV2 = useRoot().mediaV2;
  const [data, setData] = useState<JournalView | null>(null); const [failed, setFailed] = useState(false);
  const [order, setOrder] = useState<'date' | 'manual'>('date');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false); const [busy, setBusy] = useState(false);
  const editor = useRef<EditorHandle>(null);
  // 방금 저장이 돌려준 기록 (flush 직후에는 화면의 목록이 아직 옛것이다)
  const fresh = useRef(new Map<string, JournalEntryView>());

  const read = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch(loadUrl('studio-project-journal', new URL(window.location.href), { id: workId }), { credentials: 'same-origin' });
      const env = decode<Envelope<JournalView>>(await res.text());
      if (!('data' in env)) throw new Error('journal');
      setData(env.data);
    } catch { setFailed(true); }
  }, [workId]);
  useEffect(() => { void read(); }, [read]);

  if (failed) return <Alert tone="danger" title={t('Couldn’t load your build journal')}><Button size="sm" variant="secondary" onClick={() => void read()}>{t('Try again')}</Button></Alert>;
  if (!data) return <p className="lf-caption" aria-busy="true">{t('Loading…')}</p>;

  const list = sortEntries(data.entries, order);
  const current = list.find((e) => e.id === open) ?? null;
  const picked = list.filter((e) => e.selected);
  const put = (entry: JournalEntryView) => { fresh.current.set(entry.id, entry); setData((d) => d && { ...d, entries: d.entries.map((e) => (e.id === entry.id ? { ...entry, selected: e.selected, position: e.position } : e)) }); };
  const addFile = (file: JournalFile) => setData((d) => d && { ...d, files: { ...d.files, [file.id]: file } });
  /** 다른 기록으로 가기 전에 고치던 것을 저장한다. 저장하지 못하면 그대로 둔다 */
  const go = async (id: string | null) => { if (editor.current && !(await editor.current.flush())) return; setOpen(id); };
  const create = async () => {
    if (editor.current && !(await editor.current.flush())) return;
    setBusy(true);
    try {
      const r = await api.createJournalEntry(workId);
      if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
      setData((d) => d && { ...d, entries: [...d.entries, r.entry] }); setOpen(r.entry.id);
    } finally { setBusy(false); }
  };
  const select = async (id: string, selected: boolean) => {
    const mark = (v: boolean) => setData((d) => d && { ...d, entries: d.entries.map((e) => (e.id === id ? { ...e, selected: v } : e)) });
    mark(selected);
    try { const r = await api.selectJournalEntry(id, selected); if (!('ok' in r)) throw new Error(r.error); }
    catch { mark(!selected); toast({ title: t('Could not save'), tone: 'danger' }); }
  };
  const move = async (from: number, to: number) => {
    const next = [...list]; const [x] = next.splice(from, 1); next.splice(to, 0, x!);
    const at = new Map(next.map((e, i) => [e.id, i]));
    setData((d) => d && { ...d, entries: d.entries.map((e) => ({ ...e, position: at.get(e.id)! })) });
    const r = await api.orderJournal(workId, next.map((e) => e.id));
    if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); void read(); }
  };
  const remove = async (e: JournalEntryView) => {
    // 3D 스토리가 켜져 있으면 지우기 전에 이 일지를 쓰는 곳을 보여 준다 (R03). 꺼져 있으면 impact가 null — 옛 확인 창
    const used = await api.journalImpact(e.id).catch(() => null);
    const impact = used && 'ok' in used ? used.impact : null;
    const items: [string, string][] = impact ? [
      ...(impact.published ? [[t('Published excerpts: {n}', { n: impact.published }), t('They stay in the published version until you publish again.')] as [string, string]] : []),
      ...(impact.draft ? [[t('The “Making of” block in your draft'), t('This excerpt leaves it. Other excerpts stay.')] as [string, string]] : []),
    ] : [];
    const ok = await confirm({ title: t('Delete this entry?'), description: t('The entry, its private memo and its files are deleted for good. An excerpt you already published stays on your work page until you publish the story again.'), confirmLabel: t('Delete'),
      content: items.length ? <ul className="lf-jn__confirm" data-testid="journal-impact">{items.map(([head, body]) => <li key={head}><b>{head}</b><p className="lf-caption">{body}</p></li>)}</ul> : undefined });
    if (!ok) return;
    const r = await api.deleteJournalEntry(e.id);
    if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
    editor.current?.drop();
    setOpen(null); setData((d) => d && { ...d, entries: d.entries.filter((x) => x.id !== e.id) }); router.refresh();
  };
  const openAdd = async () => { if (!editor.current || (await editor.current.flush())) setAdding(true); };
  const addToStory = async () => {
    setBusy(true);
    try {
      const r = await api.addJournalToStory(workId, picked.map((e) => e.id));
      if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
      setAdding(false); toast({ title: t('Added to the story. Visitors see it after you publish the story.'), tone: 'success' });
      await read(); router.refresh();
    } finally { setBusy(false); }
  };
  const makeVideo = async () => {
    if (editor.current && !(await editor.current.flush())) return;
    // 공개하려고 고른 발췌 사진만 넘긴다 — 나머지 일지 사진은 영상에도 담지 않는다
    const ids = picked.flatMap((e) => (fresh.current.get(e.id) ?? e).excerptMediaIds);
    if (!ids.length) { toast({ title: t('Choose the photos to publish in the chosen entries first.'), tone: 'info' }); return; }
    router.push(entryHref({ workId, intent: 'promo', origin: 'showcase', mediaIds: ids }));
  };

  return (
    <div className="lf-jn" data-open={current ? '' : undefined}>
      <div className="lf-jn__bar">
        <SegmentedControl aria-label={t('Entry order')} value={order} onValueChange={(v) => setOrder(v as 'date' | 'manual')} options={[{ value: 'date', label: t('By date') }, { value: 'manual', label: t('My order') }]} />
        <p className="lf-caption lf-jn__count">
          {t('Entries: {n}', { n: list.length })}
          {data.posts > 0 && <> · <Link href={`/studio/projects/${workId}?tab=feed&filter=log`} className="lf-jn__posts">{t('Linked posts: {n}', { n: data.posts })}</Link></>}
          {' · '}{t('Everything here is private unless you choose it')}
        </p>
        <Button variant="secondary" loading={busy && !adding} leadingIcon={<Plus size={16} />} onClick={() => void create()}>{t('New entry')}</Button>
      </div>
      <div className="lf-jn__cols">
        {list.length === 0 ? <p className="lf-caption lf-jn__empty">{t('Write down your sketches, size checks and failed tries. Only you can see them.')}</p> : (
          <ul className="lf-jn__list">
            {list.map((e, i) => {
              const [tone, label] = BADGE[badgeOf(e)];
              return (
                <li key={e.id} className="lf-jn__row" data-current={e.id === current?.id || undefined} data-testid="journal-row">
                  <label className="lf-jn__pick"><input type="checkbox" checked={e.selected} aria-label={t('Choose {name}', { name: nameOf(t, e) })} onChange={(x) => void select(e.id, x.target.checked)} /></label>
                  <button type="button" className="lf-jn__open" aria-current={e.id === current?.id || undefined} onClick={() => void go(e.id)}>
                    <Thumb file={data.files[e.mediaIds[0] ?? '']} />
                    <span className="lf-jn__meta">
                      <span className="lf-caption">{[e.madeOn ? day(t, e.madeOn) : t('No date'), stageLabel(t, e.stage)].filter(Boolean).join(' · ')}</span>
                      <b className="lf-clamp1">{nameOf(t, e)}</b>
                      <span><Tag color={tone} dot={tone !== 'neutral'}>{t(label)}</Tag></span>
                    </span>
                  </button>
                  {order === 'manual' && (
                    <span className="lf-jn__move">
                      <IconButton variant="ghost" icon={<ArrowUp size={16} />} aria-label={t('Move {name} up', { name: nameOf(t, e) })} disabled={i === 0} onClick={() => void move(i, i - 1)} />
                      <IconButton variant="ghost" icon={<ArrowDown size={16} />} aria-label={t('Move {name} down', { name: nameOf(t, e) })} disabled={i === list.length - 1} onClick={() => void move(i, i + 1)} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {current && <Editor key={current.id} ref={editor} workId={workId} entry={current} files={data.files} revisions={data.revisions} onEntry={put} onFile={addFile} onCopy={() => void read()}
          onSelect={(v) => void select(current.id, v)} onBack={() => void go(null)} onDelete={() => void remove(current)} />}
      </div>
      {picked.length > 0 && (
        <div className="lf-jn__chosen" data-testid="journal-chosen">
          <div><b>{t('Chosen entries: {n}', { n: picked.length })}</b><p className="lf-caption">{t('Only the chosen photos and excerpt sentences go over. Private memos are left out.')}</p></div>
          <div className="lf-jn__chosenacts">
            <Button variant="secondary" leadingIcon={<LayoutList size={16} />} onClick={() => void openAdd()}>{t('Add to the work page')}</Button>
            {mediaV2 && <Button variant="primary" leadingIcon={<Clapperboard size={16} />} onClick={() => void makeVideo()}>{t('Make a build video')}</Button>}
          </div>
        </div>
      )}
      <Dialog open={adding} onOpenChange={(o) => { if (!o) setAdding(false); }} size="md" title={t('Add to the work page')}
        description={t('These titles, excerpts and chosen photos go into the story. Visitors see them after you publish the story.')}
        footer={<><Button variant="ghost" onClick={() => setAdding(false)}>{t('Cancel')}</Button>
          <Button variant="primary" loading={busy} disabled={picked.length > STORY_LIMITS.entries} onClick={() => void addToStory()}>{t('Add')}</Button></>}>
        <ul className="lf-jn__confirm">
          {picked.map((e) => (
            <li key={e.id}><b>{nameOf(t, e)}</b><p className="lf-caption">{e.excerptText.trim() || t('No excerpt — only the title and photos go over')}</p>
              <p className="lf-caption">{t('Photos: {n}', { n: e.excerptMediaIds.length })}{e.needsCheck ? ` · ${t('Check the excerpt')}` : ''}</p></li>
          ))}
        </ul>
        {picked.length > STORY_LIMITS.entries && <Alert tone="warning" title={t('A story holds up to {n} entries.', { n: STORY_LIMITS.entries })} />}
        <LinkButton href={`/studio/projects/${workId}/story`} variant="ghost" size="sm">{t('Open the story editor')}</LinkButton>
      </Dialog>
    </div>
  );
}

type Status = 'saved' | 'saving' | 'error' | 'conflict';
type EditorHandle = { flush: () => Promise<boolean>; drop: () => void };
const RETRY = [2000, 5000, 15_000];
const fieldsOf = (e: JournalEntryView): JournalFields => Object.fromEntries(JOURNAL_KEYS.map((k) => [k, e[k]])) as JournalFields;
const dirtyOf = (now: JournalFields, saved: JournalFields) => Object.fromEntries(JOURNAL_KEYS.filter((k) => JSON.stringify(now[k]) !== JSON.stringify(saved[k])).map((k) => [k, now[k]])) as Partial<JournalFields>;

const Editor = forwardRef<EditorHandle, {
  workId: string; entry: JournalEntryView; files: Record<string, JournalFile>; revisions: JournalView['revisions'];
  onEntry: (e: JournalEntryView) => void; onFile: (f: JournalFile) => void; onCopy: () => void; onSelect: (v: boolean) => void; onBack: () => void; onDelete: () => void;
}>(function Editor({ workId, entry, files, revisions, onEntry, onFile, onCopy, onSelect, onBack, onDelete }, ref) {
  const t = useT(); const { toast } = useToast();
  const [draft, setDraft] = useState(() => fieldsOf(entry));
  const [status, setStatus] = useState<Status>('saved'); const [savedAt, setSavedAt] = useState(entry.updatedAt);
  const [theirs, setTheirs] = useState<JournalEntryView | null>(null); const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const latest = useRef(draft); latest.current = draft;
  const saved = useRef(fieldsOf(entry)); const version = useRef(entry.version);
  const running = useRef<Promise<boolean> | null>(null); const tries = useRef(0); const dropped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = useRef(true);

  /** 서버가 돌려준 값으로 바꾼다 (원본 다시 가져오기 · 확인 · 최신 불러오기) */
  const take = (e: JournalEntryView) => {
    saved.current = fieldsOf(e); version.current = e.version; latest.current = fieldsOf(e); setDraft(fieldsOf(e)); setSavedAt(e.updatedAt); setTheirs(null); setStatus('saved'); onEntry(e);
  };
  const conflicted = useRef(false);
  /** 남은 것을 저장한다. 한 번에 하나, 응답 뒤 남은 것을 다시 보낸다. 다 저장되면 true */
  const save = useCallback(async (): Promise<boolean> => {
    if (running.current) await running.current;
    clearTimeout(timer.current);
    if (dropped.current) return true;
    if (conflicted.current) return false;
    const run = (async () => {
      for (;;) {
        const sent = latest.current; const changes = dirtyOf(sent, saved.current);
        if (!Object.keys(changes).length) { setStatus('saved'); return true; }
        setStatus('saving');
        try {
          const r = await api.saveJournalEntry(entry.id, version.current, changes);
          if ('ok' in r) {
            saved.current = { ...saved.current, ...changes }; version.current = r.entry.version; tries.current = 0; setSavedAt(r.entry.updatedAt);
            // 서버가 발췌 사진을 걸렀으면 화면도 따른다
            if (changes.excerptMediaIds || changes.mediaIds) { saved.current.excerptMediaIds = r.entry.excerptMediaIds; if (latest.current.excerptMediaIds === sent.excerptMediaIds) { latest.current = { ...latest.current, excerptMediaIds: r.entry.excerptMediaIds }; setDraft(latest.current); } }
            onEntry(r.entry); continue;
          }
          if (r.code === 'CONFLICT' && 'theirs' in r && r.theirs) { conflicted.current = true; setTheirs(r.theirs); setStatus('conflict'); return false; }
          setError(r.error); setStatus('error'); return false; // 검증 오류는 다시 보내지 않는다
        } catch {
          setError(''); setStatus('error');
          const wait = RETRY[tries.current]; tries.current += 1;
          if (wait && alive.current) timer.current = setTimeout(() => void save(), wait);
          return false;
        }
      }
    })();
    running.current = run;
    try { return await run; } finally { running.current = null; }
  }, [entry.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(ref, () => ({ flush: save, drop: () => { dropped.current = true; clearTimeout(timer.current); } }), [save]);
  const dirty = Object.keys(dirtyOf(draft, saved.current)).length > 0;
  useEffect(() => {
    if (!dirty || conflicted.current) return;
    clearTimeout(timer.current); tries.current = 0;
    timer.current = setTimeout(() => void save(), STORY_AUTOSAVE_MS);
    return () => clearTimeout(timer.current);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn); return () => removeEventListener('beforeunload', warn);
  }, [dirty]);
  // 다른 화면 · 탭으로 가면 남은 것을 보낸다
  useEffect(() => {
    alive.current = true;
    const online = () => { tries.current = 0; void save(); };
    addEventListener('online', online);
    return () => { removeEventListener('online', online); void save(); alive.current = false; };
  }, [save]);

  const set = <K extends keyof JournalFields>(k: K, v: JournalFields[K]) => { setDraft((d) => ({ ...d, [k]: v })); if (status === 'error') setStatus('saved'); };
  const upload = async (list: FileList | null) => {
    const room = JOURNAL_LIMITS.media - latest.current.mediaIds.length;
    setUploading(true);
    try {
      for (const file of [...(list ?? [])].slice(0, room)) {
        const form = new FormData(); form.set('file', file);
        const r = await api.uploadJournalMedia(workId, form);
        if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); break; }
        onFile(r.file); latest.current = { ...latest.current, mediaIds: [...latest.current.mediaIds, r.file.id] }; setDraft(latest.current);
      }
    } catch (e) { toast({ title: e instanceof Error ? e.message : t('Could not save'), tone: 'danger' }); }
    finally { setUploading(false); }
  };
  const excerptAction = async (run: (id: string) => ReturnType<typeof api.pullJournalExcerpt>) => {
    if (!(await save())) return;
    const r = await run(entry.id);
    if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
    take(r.entry);
  };
  const resolve = async (mine: boolean) => {
    if (!theirs) return;
    conflicted.current = false;
    if (!mine) { take(theirs); return; }
    // 내가 고친 칸만 내 값으로, 나머지는 저쪽 것으로
    const changed = dirtyOf(latest.current, saved.current);
    saved.current = fieldsOf(theirs); version.current = theirs.version; latest.current = { ...saved.current, ...changed }; setDraft(latest.current); setTheirs(null);
    await save();
  };
  const asCopy = async () => {
    const r = await api.createJournalEntry(workId);
    if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return; }
    const c = await api.saveJournalEntry(r.entry.id, r.entry.version, latest.current);
    if (!('ok' in c)) { toast({ title: t(c.error), tone: 'danger' }); return; }
    // 원래 기록은 저장돼 있던(다른 탭의) 내용으로 둔다
    conflicted.current = false;
    if (theirs) take(theirs); else { latest.current = saved.current; setDraft(saved.current); setStatus('saved'); }
    toast({ title: t('Saved as a new entry'), tone: 'success' });
    onCopy();
  };

  const images = draft.mediaIds.filter((id) => files[id] && !files[id]!.video);
  const rev = revisions.find((r) => r.id === draft.revisionId);
  const check = entry.needsCheck;
  return (
    <section className="lf-jn__editor lf-panel" aria-label={t('Write an entry')} data-testid="journal-editor">
      <div className="lf-jn__edhead">
        <IconButton className="lf-jn__back" variant="ghost" icon={<ArrowLeft size={20} />} aria-label={t('Back to the list')} onClick={onBack} />
        <h2 className="lf-h2">{t('Write an entry')}</h2>
        <span className="lf-jn__status" role="status" data-testid="journal-status" data-status={status}>
          {status === 'saving' || (status === 'saved' && dirty) ? t('Saving…') : status === 'saved' ? <><CloudCheck size={16} aria-hidden />{t('Saved · {ago}', { ago: agoText(t, savedAt) })}</>
            : status === 'conflict' ? t('Changed in another tab') : t('Couldn’t save')}
        </span>
        <IconButton variant="ghost" icon={<Trash2 size={16} />} aria-label={t('Delete entry')} onClick={onDelete} />
      </div>
      {status === 'error' && (
        <Alert tone="danger" title={error ? t(error) : t('Check your connection and try again. Your edits are still here.')}>
          <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            <Button size="sm" variant="secondary" onClick={() => { tries.current = 0; void save(); }}>{t('Try again')}</Button>
            <Button size="sm" variant="ghost" onClick={() => void asCopy()}>{t('Save as a copy')}</Button>
          </span>
        </Alert>
      )}
      <label className="lf-jn__field"><span>{t('Title')}</span><Input value={draft.title} maxLength={JOURNAL_LIMITS.title} onChange={(e) => set('title', e.target.value)} /></label>
      <div className="lf-jn__two">
        <label className="lf-jn__field"><span>{t('Made on')}<small>{t('Written {date}', { date: day(t, entry.createdAt) })}</small></span><Input type="date" value={draft.madeOn ?? ''} onChange={(e) => set('madeOn', e.target.value || null)} /></label>
        <label className="lf-jn__field"><span>{t('Build stage (optional)')}</span>
          <NativeSelect value={draft.stage ?? ''} onChange={(e) => set('stage', (e.target.value || null) as JournalFields['stage'])}>
            <option value="">{t('Not chosen')}</option>
            {JOURNAL_STAGE_LABEL.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
          </NativeSelect>
        </label>
      </div>
      <div className="lf-jn__field">
        <span>{t('Photos, videos and model version')}</span>
        <ul className="lf-jn__media">
          {draft.mediaIds.map((id, i) => (
            <li key={id}>
              <Thumb file={files[id]} />
              <button type="button" className="lf-jn__remove" aria-label={t('Remove photo {n}', { n: i + 1 })} onClick={() => set('mediaIds', draft.mediaIds.filter((x) => x !== id))}><span><X size={14} aria-hidden /></span></button>
            </li>
          ))}
          {rev && <li><span className="lf-jn__thumb lf-jn__model"><Box size={16} aria-hidden />3D v{rev.number}</span></li>}
          {draft.mediaIds.length < JOURNAL_LIMITS.media && (
            <li><label className="lf-jn__thumb lf-jn__add" aria-busy={uploading || undefined}><Plus size={20} aria-hidden /><input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm" aria-label={t('Add photos or videos')} disabled={uploading} onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} /></label></li>
          )}
        </ul>
        {revisions.length > 0 && (
          <NativeSelect aria-label={t('Model version')} value={draft.revisionId ?? ''} onChange={(e) => set('revisionId', e.target.value || null)}>
            <option value="">{t('No model version')}</option>
            {revisions.map((r) => <option key={r.id} value={r.id}>3D v{r.number}</option>)}
          </NativeSelect>
        )}
      </div>
      <label className="lf-jn__field"><span>{t('What happened, including what didn’t work')}</span><Textarea rows={3} value={draft.body} maxLength={JOURNAL_LIMITS.body} onChange={(e) => set('body', e.target.value)} /></label>
      <label className="lf-jn__field"><span><span><Lock size={14} aria-hidden /> {t('Private memo')}</span><small>{t('Only you see it. It never goes into sharing or captions.')}</small></span><Textarea rows={2} value={draft.privateMemo} maxLength={JOURNAL_LIMITS.memo} onChange={(e) => set('privateMemo', e.target.value)} /></label>
      <fieldset className="lf-jn__excerpt">
        <legend>{t('Public excerpt')}</legend>
        {check && (
          <Alert tone="warning" title={t('You changed the original and haven’t checked the excerpt yet')}>
            <span className="lf-jn__checkacts">
              <Button size="sm" variant="secondary" leadingIcon={<RefreshCw size={16} />} onClick={() => void excerptAction(api.pullJournalExcerpt)}>{t('Copy the original again')}</Button>
              <Button size="sm" variant="primary" leadingIcon={<Check size={16} />} onClick={() => void excerptAction(api.confirmJournalExcerpt)}>{t('I checked it')}</Button>
            </span>
          </Alert>
        )}
        <Textarea rows={3} aria-label={t('Public excerpt')} value={draft.excerptText} maxLength={JOURNAL_LIMITS.excerpt} onChange={(e) => set('excerptText', e.target.value)} />
        {!check && draft.body.trim() && draft.excerptText !== draft.body.slice(0, JOURNAL_LIMITS.excerpt) && <Button size="sm" variant="ghost" leadingIcon={<RefreshCw size={16} />} onClick={() => void excerptAction(api.pullJournalExcerpt)}>{t('Copy the original again')}</Button>}
        {images.length > 0 && (
          <div className="lf-jn__pubphotos" role="group" aria-label={t('Photos to publish')}>
            <span>{t('Photos to publish')}</span>
            {images.map((id, i) => (
              <label key={id}>
                <input type="checkbox" checked={draft.excerptMediaIds.includes(id)} aria-label={t('Publish photo {n}', { n: i + 1 })}
                  onChange={(e) => set('excerptMediaIds', draft.mediaIds.filter((x) => (x === id ? e.target.checked : draft.excerptMediaIds.includes(x))))} />
                <Thumb file={files[id]} />
              </label>
            ))}
          </div>
        )}
        <label className="lf-jn__candidate"><input type="checkbox" checked={entry.selected} onChange={(e) => onSelect(e.target.checked)} /> {t('Choose this excerpt to publish')}</label>
      </fieldset>
      <Dialog open={!!theirs} onOpenChange={() => undefined} size="sm" dismissible={false} title={t('This entry changed in another tab')} description={t('Choose which one to keep. Nothing is overwritten until you choose.')}
        footer={<>
          <Button variant="ghost" onClick={() => void asCopy()}>{t('Save as a copy')}</Button>
          <Button variant="secondary" onClick={() => void resolve(false)}>{t('Load the latest')}</Button>
          <Button variant="primary" onClick={() => void resolve(true)}>{t('Save mine')}</Button>
        </>}>
        {theirs && <p className="lf-caption">{t('Saved there: {title}', { title: nameOf(t, theirs) })}</p>}
      </Dialog>
    </section>
  );
});
