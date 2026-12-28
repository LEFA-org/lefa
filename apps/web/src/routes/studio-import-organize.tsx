import { BookOpen, Check, Combine, FileText, GripVertical, MoreHorizontal, Pencil, Plus, Redo2, Scissors, Sparkles, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useLoaderData } from 'react-router';
import { autoGroup, saveOrganization, startAi } from '@/actions/imports';
import { AiConsent } from '@/components/import/AiConsent';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { SelectionBar, StepHead, captionTitle, day } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useConfirm } from '@/components/Confirm';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Dialog, DropdownMenu, IconButton, MenuItem, MenuSeparator, NativeSelect, Radio, SearchInput, Tag } from '@/ui';
import type { ImportItemView } from '@api/lib/queries/imports';
import type { load } from '@api/loaders/studio-import-step';

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Organize');

// 표지는 역할이 아니라 묶음의 coverId (항목 하나) — 썸네일을 눌러 고른다. 예전 작업의 'cover'는 불러올 때 Post + 그 묶음의 표지로 바꾼다
type Role = 'post' | 'gallery' | 'build_log';
type Mode = 'project' | 'post' | 'existing';
type G = { id: string; title: string; mode: Mode; targetProjectId: string | null; suggested: boolean; ai?: boolean; coverId: string | null; items: { id: string; role: Role; alsoGallery: boolean }[] };
const ROLE: Record<Role, string> = { post: 'Post', gallery: 'Gallery', build_log: 'Build log' }; // 그릴 때 t()로
const time = (i?: ImportItemView) => i?.takenAt ?? '';
const short = (t: string) => (t.length > 20 ? `${t.slice(0, 19)}…` : t);

export default function ImportOrganizeRoute() {
  const d = useLoaderData<typeof clientLoader>();
  // 자동 묶기를 다시 하면 처음부터 다시 그린다
  return <Organize key={d.groups.map((g) => g.id).join()} />;
}

/** 묶음마다 표지는 하나 (새 프로젝트만) — 고른 항목이 없어졌거나 제작 기록이 되면 제작 기록이 아닌 것 중 가장 늦은 항목, 전부 제작 기록이면 표지 없음 */
function fixCoverIn(g: G, byId: Map<string, ImportItemView>): G {
  if (g.mode !== 'project') return g;
  if (g.items.some((x) => x.id === g.coverId && x.role !== 'build_log')) return g;
  const latest = g.items.filter((x) => x.role !== 'build_log').sort((a, b) => time(byId.get(a.id)).localeCompare(time(byId.get(b.id)))).at(-1);
  return { ...g, coverId: latest?.id ?? null };
}

// IMP-07 묶기 — 묶음 하나가 프로젝트 초안 하나. 상태는 화면에 두고 Continue에서 한 번에 저장한다
function Organize() {
  const ask = useConfirm();
  const { job, items, groups: initial, projects, ai } = useLoaderData<typeof clientLoader>();
  const [askAi, setAskAi] = useState(false);
  const aiState = job.stats.ai?.step === 'organize' ? job.stats.ai : null;
  const aiRunning = aiState?.status === 'running';
  const router = useRouter(); const t = useT();
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const usable = items.filter((i) => i.selected && i.status === 'ok');
  // 글이 없는 로컬 사진은 게시물 초안 대신 갤러리 사진이 기본이다
  const plain: Role = job.source === 'files' ? 'gallery' : 'post';
  const [groups, setGroups] = useState<G[]>(() => initial.filter((g) => g.status === 'pending').map((g) => {
    const its = usable.filter((i) => i.groupId === g.id).sort((a, b) => time(a).localeCompare(time(b)));
    // 표지: 저장해 둔 사진이 든 항목 → 예전 작업의 'cover' 항목 (fixCover가 나머지를 채운다)
    const cover = its.find((i) => g.coverKey && i.media.some((m) => m.key === g.coverKey)) ?? its.find((i) => i.role === 'cover');
    return { id: g.id, title: g.title, mode: g.mode, targetProjectId: g.targetProjectId, suggested: g.suggested, ai: g.ai, coverId: cover?.id ?? null,
      items: its.map((i) => {
        // 예전 "제작 기록에도" 표시가 있던 항목은 (갤러리에도 들어가는) 제작 기록 게시물로
        if (i.alsoBuildLog && i.role !== 'build_log') return { id: i.id, role: 'build_log' as Role, alsoGallery: true };
        return { id: i.id, role: i.role === 'cover' ? 'post' as Role : i.role, alsoGallery: i.alsoGallery };
      }) };
  }).map((g) => fixCoverIn(g, byId)));
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [picking, setPicking] = useState<string | null>(null); // 기존 프로젝트 고르는 묶음
  const [pickLog, setPickLog] = useState(false); // 고른 프로젝트의 제작 기록으로 쓰는 중인가
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  // 되돌리기 (Ctrl/⌘ Z) · 다시 하기 (Ctrl/⌘ Shift Z): 묶음과 "뺀 것"의 모양을 한 걸음마다 적어 둔다. 같은 칸(제목)을 이어 고치는 동안은 한 걸음
  type Snap = { groups: G[]; excluded: Set<string> };
  type Step = { s: Snap; label: string | null };
  const cur = useRef<Snap>({ groups, excluded }); cur.current = { groups, excluded };
  const past = useRef<Step[]>([]); const future = useRef<Step[]>([]); const lastKey = useRef<string | null>(null);
  const [note, setNote] = useState<{ kind: 'done' | 'undone'; text: string } | null>(null);
  const [dragGroup, setDragGroup] = useState<string | null>(null); const [overMerge, setOverMerge] = useState<string | null>(null);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform ?? '');
  const record = (label: string | null, key: string | null = null) => {
    if (key && key === lastKey.current) return;
    lastKey.current = key;
    past.current.push({ s: cur.current, label }); if (past.current.length > 100) past.current.shift();
    future.current = [];
    setNote(label ? { kind: 'done', text: label } : null);
  };
  const restore = (s: Snap) => { setGroups(s.groups); setExcluded(s.excluded); lastKey.current = null; setChecked(new Set()); };
  const undo = () => { const h = past.current.pop(); if (!h) return; future.current.push({ s: cur.current, label: h.label }); restore(h.s); setNote({ kind: 'undone', text: h.label ?? t('your last change') }); };
  const redo = () => { const h = future.current.pop(); if (!h) return; past.current.push({ s: cur.current, label: h.label }); restore(h.s); setNote({ kind: 'done', text: h.label ?? t('your last change') }); };
  const hist = useRef({ undo, redo, blocked: false }); hist.current = { undo, redo, blocked: !!picking || busy };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
      const el = e.target as HTMLElement | null;
      // 글을 고치는 중이면 브라우저의 글자 되돌리기에 맡긴다
      if (el?.isContentEditable || el?.tagName === 'TEXTAREA' || (el?.tagName === 'INPUT' && !['checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type))) return;
      if (hist.current.blocked) return;
      e.preventDefault();
      if (k === 'y' || e.shiftKey) hist.current.redo(); else hist.current.undo();
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []);
  const grouped = new Set(groups.flatMap((g) => g.items.map((x) => x.id)));
  const ungrouped = usable.filter((i) => !grouped.has(i.id) && !excluded.has(i.id));
  const word = job.source === 'instagram' ? 'post' : 'photo';

  const byTime = (g: G): G => ({ ...g, items: [...g.items].sort((a, b) => time(byId.get(a.id)).localeCompare(time(byId.get(b.id)))) });
  const update = (fn: (gs: G[]) => G[], label: string | null = null, key: string | null = null) => { record(label, key); setGroups((gs) => fn(gs.map((g) => ({ ...g, items: [...g.items] }))).map(byTime).map((g) => fixCoverIn(g, byId))); };
  const move = (itemId: string, to: string | null) => {
    setExcluded((s) => { const n = new Set(s); n.delete(itemId); return n; });
    update((gs) => { for (const g of gs) g.items = g.items.filter((x) => x.id !== itemId); const t = gs.find((g) => g.id === to); if (t) t.items.push({ id: itemId, role: plain, alsoGallery: true }); return gs; }, t('Moved a post'));
  };
  const setRole = (gid: string, itemId: string, role: Role) => update((gs) => gs.map((g) => (g.id !== gid ? g : { ...g, items: g.items.map((x) => (x.id === itemId ? { ...x, role } : x)) })), role === 'build_log' ? t('Used a post as a build log') : t('Changed what a post is used for'));
  // 표지는 묶음마다 하나 — 제작 기록 게시물은 표지가 될 수 없다 (fixCoverIn이 거른다)
  const setCover = (gid: string, itemId: string) => update((gs) => gs.map((g) => (g.id === gid ? { ...g, coverId: itemId } : g)), t('Changed the cover'));
  const setAlsoGallery = (gid: string, itemId: string, on: boolean) => update((gs) => gs.map((g) => (g.id !== gid ? g : { ...g, items: g.items.map((x) => (x.id === itemId ? { ...x, alsoGallery: on } : x)) })), on ? t('Its photos will also go to the gallery') : t('Its photos will stay in the build log only'));
  const newGroup = (itemIds: string[] = [], mode: Mode = 'project', title?: string, label: string = t('Made a new group')) => {
    const id = crypto.randomUUID();
    update((gs) => { for (const g of gs) g.items = g.items.filter((x) => !itemIds.includes(x.id)); return [...gs, { id, title: title ?? (itemIds[0] ? captionTitle(byId.get(itemIds[0])?.caption ?? '', t) : t('New creation')), mode, targetProjectId: null, suggested: false, coverId: null, items: itemIds.map((i) => ({ id: i, role: plain, alsoGallery: true })) }]; }, label);
    setExcluded((s) => { const n = new Set(s); itemIds.forEach((i) => n.delete(i)); return n; });
    return id;
  };
  const split = (g: G) => { const ids = g.items.filter((x) => checked.has(x.id)).map((x) => x.id); if (!ids.length || ids.length === g.items.length) return; newGroup(ids, 'project', `${g.title} (2)`, t('Split into a new group')); setChecked(new Set()); };
  const merge = (into: string, from: string) => update((gs) => { const a = gs.find((g) => g.id === into)!, b = gs.find((g) => g.id === from)!; a.items.push(...b.items); return gs.filter((g) => g.id !== from); }, t('Merged “{from}” into “{into}”', { from: short(groups.find((g) => g.id === from)?.title ?? ''), into: short(groups.find((g) => g.id === into)?.title ?? '') }));
  // 묶음 전체를 고른 프로젝트의 제작 기록으로: 내 프로젝트에 더하되 게시물은 모두 제작 기록 (글 하나로 합쳐진다)
  const asBuildLog = (gid: string, projectId: string) => update((gs) => gs.map((g) => (g.id !== gid ? g : { ...g, mode: 'existing' as Mode, targetProjectId: projectId, items: g.items.map((x) => ({ ...x, role: 'build_log' as Role })) })),
    t('Made “{title}” a build log of “{project}”', { title: short(groups.find((g) => g.id === gid)?.title ?? ''), project: short(projects.find((p) => p.id === projectId)?.title ?? '') }));
  const patch = (gid: string, p: Partial<G>) => update((gs) => gs.map((g) => (g.id === gid ? { ...g, ...p } : g)), null, 'title' in p ? `title:${gid}` : null);
  const exclude = (ids: string[]) => { setExcluded((s) => new Set([...s, ...ids])); update((gs) => { for (const g of gs) g.items = g.items.filter((x) => !ids.includes(x.id)); return gs; }, t('Left out {items}', { items: t.plural(ids.length, word) })); };

  // 묶지 않은 게시물을 각각 새 프로젝트 하나씩으로 (한 걸음으로 되돌릴 수 있다)
  const eachAProject = (ids: string[]) => {
    const todo = ids.map((id) => byId.get(id)).filter(Boolean) as ImportItemView[]; if (!todo.length) return;
    setExcluded((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n; });
    update((gs) => [...gs, ...todo.map((i) => ({ id: crypto.randomUUID(), title: captionTitle(i.caption, t), mode: 'project' as Mode, targetProjectId: null, suggested: false, coverId: i.id, items: [{ id: i.id, role: plain, alsoGallery: true }] }))],
      t('Made {projects} from posts that weren’t grouped', { projects: t.plural(todo.length, 'work') }));
  };
  // 묶지 않은 게시물(제외하지 않은 것)은 가져오지 않는 게 아니라 각각 새 프로젝트 초안 하나씩 — 만들 때 이 자리에서 묶음으로 바꿔 보낸다
  const solo: G[] = ungrouped.map((i) => ({ id: crypto.randomUUID(), title: captionTitle(i.caption, t), mode: 'project' as Mode, targetProjectId: null, suggested: false, coverId: i.id, items: [{ id: i.id, role: plain, alsoGallery: true }] }));
  const live = [...groups.filter((g) => g.items.length), ...solo];
  const nProjects = live.filter((g) => g.mode !== 'post').length, nPosts = live.filter((g) => g.mode === 'post').length;
  async function next() {
    setError(null);
    const missing = live.find((g) => g.mode === 'existing' && !g.targetProjectId);
    if (missing) { setError(t('Pick a work for “{title}”.', { title: missing.title })); return; }
    if (!live.length) { setError(t('Make at least one group.')); return; }
    setBusy(true);
    const r = await saveOrganization(job.id, live.map((g) => {
      // 표지는 고른 항목의 첫 사진 (새 프로젝트만 — 기존 프로젝트의 표지는 건드리지 않는다)
      const cover = g.mode === 'project' ? g.items.find((x) => x.id === g.coverId) : undefined;
      return { id: g.id, title: g.title, mode: g.mode, targetProjectId: g.targetProjectId, coverKey: cover ? byId.get(cover.id)?.media[0]?.key ?? null : null, items: g.items };
    }), [...excluded]);
    if (r?.error) { setError(t(r.error)); setBusy(false); return; }
    router.push(`/studio/import/${job.id}/review`);
  }
  async function suggest() {
    if (!(await ask({ title: t('Suggest groups again? Your changes on this page are replaced.'), tone: 'primary' }))) return;
    setBusy(true); await autoGroup(job.id); setBusy(false); router.refresh();
  }
  const GROUP = 'text/x-lefa-group', ITEM = 'text/x-lefa-item';
  const drop = (to: string | null) => ({
    onDragOver: (e: DragEvent) => {
      if (e.dataTransfer.types.includes(GROUP)) { if (to && dragGroup && dragGroup !== to) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOverMerge(to); } return; }
      if (e.dataTransfer.types.includes(ITEM)) { e.preventDefault(); e.currentTarget.setAttribute('data-over', ''); }
    },
    onDragLeave: (e: DragEvent) => {
      if (e.dataTransfer.types.includes(GROUP)) { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverMerge((o) => (o === to ? null : o)); return; }
      e.currentTarget.removeAttribute('data-over');
    },
    onDrop: (e: DragEvent) => {
      const gid = e.dataTransfer.getData(GROUP);
      if (gid) { e.preventDefault(); if (to && gid !== to) merge(to, gid); setDragGroup(null); setOverMerge(null); return; }
      e.preventDefault(); e.currentTarget.removeAttribute('data-over'); const id = e.dataTransfer.getData(ITEM); if (id) move(id, to);
    },
  });
  const suggested = groups.filter((g) => g.suggested && g.items.length > 1).length;
  const aiGroups = groups.filter((g) => g.ai).length;
  async function runAi() {
    setAskAi(false); setError(null);
    const r = await startAi(job.id, 'organize');
    if (r?.error) setError(r.error); else router.refresh();
  }
  const target = (id: string | null) => projects.find((p) => p.id === id);

  return (
    <div className="lf-stack lf-im-page" style={{ gap: 16 }}>
      <StepHead step={2} title={t('Organize your creations')} sub={t('Group posts that show the same build. Each group becomes one work draft.')}
        right={<div className="lf-row" style={{ gap: 8 }}>
          <IconButton size="sm" variant="ghost" icon={<Undo2 size={16} />} aria-label={t('Undo')} title={`${t('Undo')} (${mac ? '⌘Z' : 'Ctrl+Z'})`} disabled={!past.current.length || busy} onClick={undo} />
          <IconButton size="sm" variant="ghost" icon={<Redo2 size={16} />} aria-label={t('Redo')} title={`${t('Redo')} (${mac ? '⌘⇧Z' : 'Ctrl+Shift+Z'})`} disabled={!future.current.length || busy} onClick={redo} />
          {ai && !job.targetProjectId && <Button size="sm" variant="secondary" leadingIcon={<Sparkles size={14} />} loading={aiRunning} disabled={busy} onClick={() => setAskAi(true)}>{aiRunning ? t('Grouping with AI…') : t('Suggest groups with AI')}</Button>}
          <Button size="sm" variant="secondary" loading={busy} disabled={aiRunning} onClick={() => void suggest()}>{t('Suggest groups again')}</Button>
        </div>} />
      <RefreshWhile active={aiRunning} ms={1500} />
      <AiConsent step="organize" count={usable.length} word={word} open={askAi} onClose={() => setAskAi(false)} onConfirm={() => void runAi()} />
      {aiState?.status === 'failed' && <Alert tone="warning" title={t('AI suggestions aren’t available right now')}>{aiState.error && /set up|available|a lot today/.test(aiState.error) ? aiState.error : t('Keep going by hand — nothing is lost.')}</Alert>}
      {aiGroups > 0 && aiState?.status === 'done' ? <Alert tone="info" title={t('AI grouped {items} into {projects}', { items: t.plural(aiState.grouped ?? 0, word), projects: t.plural(aiGroups, 'work') })}>{aiState.unsure ? t('It left {items} it wasn’t sure about in Not grouped, and suggested titles, tags and roles. Change anything — nothing is created until you review.', { items: t.plural(aiState.unsure, word) }) : t('It suggested titles, tags and roles. Change anything — nothing is created until you review.')}</Alert>
      : suggested > 0 ? <Alert tone="info" title={t('We suggested {groups}', { groups: t.plural(suggested, 'group') })}>{t('Posts that share tags and were posted close together are grouped. Move, split or merge them — nothing is created until you review.')}</Alert>
        : job.targetProjectId ? <Alert tone="info" title={t('Everything goes into one work')}>{t('Split posts out into new groups if some belong to another creation.')}</Alert>
        : <Alert tone="info" title={t('We couldn’t group these automatically')}><span className="lf-onmouse">{t('Each post is its own group. Drag posts together, or use Move to, to make works.')}</span><span className="lf-ontouch">{t('Each post is its own group. Open the ⋯ button on a post to move it and make works.')}</span></Alert>}
      {(note || groups.length > 1) && <div className={`lf-im-note${note ? '' : ' lf-im-note--hint'}`} role="status">
        <span>{note ? (note.kind === 'undone' ? t('Undone: {what}', { what: note.text }) : note.text) : t('Drag a group by its handle onto another group to merge them. Undo with {keys}.', { keys: mac ? '⌘Z' : 'Ctrl+Z' })}</span>
        {note && note.kind === 'done' && past.current.length > 0 && <Button size="sm" variant="ghost" leadingIcon={<Undo2 size={14} />} onClick={undo}>{t('Undo')}</Button>}
        {note && note.kind === 'undone' && future.current.length > 0 && <Button size="sm" variant="ghost" leadingIcon={<Redo2 size={14} />} onClick={redo}>{t('Redo')}</Button>}
      </div>}
      <div className="lf-im-cols lf-im-cols--organize">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {groups.map((g) => {
            const cover = byId.get(g.coverId ?? g.items[0]?.id ?? '');
            const its = g.items.map((x) => byId.get(x.id)).filter(Boolean) as ImportItemView[];
            const photos = its.reduce((n, i) => n + i.media.length, 0);
            const dates = its.map((i) => i.takenAt).filter(Boolean).sort() as string[];
            const nChecked = g.items.filter((x) => checked.has(x.id)).length;
            return (
              <section key={g.id} className="lf-panel lf-im-group" aria-label={g.title} {...drop(g.id)} data-dragging={dragGroup === g.id ? '' : undefined} data-merge-target={dragGroup && dragGroup !== g.id ? '' : undefined} data-merge-over={overMerge === g.id ? '' : undefined}
                data-merge-label={dragGroup && dragGroup !== g.id ? t('Drop to merge “{from}” into this group', { from: short(groups.find((x) => x.id === dragGroup)?.title ?? '') }) : undefined}>
                <header className="lf-im-group__head">
                  {groups.length > 1 && <span className="lf-im-group__grip" draggable title={t('Drag onto another group to merge them')} onDragStart={(e) => { e.dataTransfer.setData(GROUP, g.id); e.dataTransfer.effectAllowed = 'move'; const h = e.currentTarget.closest('header'); if (h) e.dataTransfer.setDragImage(h, 24, 24); setDragGroup(g.id); }} onDragEnd={() => { setDragGroup(null); setOverMerge(null); }}><GripVertical size={18} aria-hidden /></span>}
                  <span className="lf-im-group__cover">{cover?.media[0] && <img src={cover.media[0].url} alt="" loading="lazy" decoding="async" />}</span>
                  <div className="lf-stack" style={{ gap: 4, minWidth: 0, flex: 1 }}>
                    <div className="lf-row" style={{ gap: 6 }}>
                      <input className="lf-im-title" value={g.title} aria-label={t('Group title')} maxLength={120} size={Math.min(40, Math.max(8, g.title.length + 1))} onChange={(e) => patch(g.id, { title: e.currentTarget.value })} />
                      <Pencil size={14} className="lf-muted" aria-hidden />
                      {g.ai ? <Tag color="info">{t('AI suggested')}</Tag> : g.suggested && g.items.length > 1 && <Tag color="info">{t('Suggested')}</Tag>}
                    </div>
                    <span className="lf-caption">{word === 'post' ? `${t.plural(its.length, word)} · ` : ''}{t.plural(photos, 'photo')}{g.mode !== 'post' && g.items.some((x) => x.role === 'build_log') ? ` · ${t.plural(1, 'build log')}` : ''}{dates.length ? ` · ${day(t, dates[0]!)}${dates.length > 1 && day(t, dates[0]!) !== day(t, dates.at(-1)!) ? ` – ${day(t, dates.at(-1)!)}` : ''}` : ''}</span>
                  </div>
                  <NativeSelect aria-label={t('What to make from this group')} value={g.mode} onChange={(e) => { const m = e.currentTarget.value; if (m === 'existing') { setPickLog(false); setPicking(g.id); } else if (m === 'buildlog') { setPickLog(true); setPicking(g.id); } else patch(g.id, { mode: m as Mode }); }} className="lf-im-mode">
                    <option value="project">{t('New work')}</option>
                    <option value="post">{t('Make it a post')}</option>
                    <option value="existing">{g.mode === 'existing' && target(g.targetProjectId) ? (g.items.length > 0 && g.items.every((x) => x.role === 'build_log') ? t('Build log of “{title}”', { title: short(target(g.targetProjectId)!.title) }) : t('Add to “{title}”', { title: short(target(g.targetProjectId)!.title) })) : t('Add to a work…')}</option>
                    <option value="buildlog">{t('Use as a build log of a work…')}</option>
                  </NativeSelect>
                  <div className="lf-row" style={{ gap: 2 }}>
                    {g.mode === 'post' && <Button size="sm" variant="secondary" leadingIcon={<BookOpen size={14} />} onClick={() => { setPickLog(true); setPicking(g.id); }} title={t('Instead of a separate post, add these posts as one build log entry on one of your works')}>{t('Use as build log')}</Button>}
                    <Button size="sm" variant="ghost" leadingIcon={<Scissors size={14} />} disabled={!nChecked || nChecked === g.items.length} onClick={() => split(g)} title={t('Tick posts, then split them into a new group')}>{t('Split')}</Button>
                    <DropdownMenu aria-label={t('Merge with')} width={360} trigger={<Button size="sm" variant="secondary" leadingIcon={<Combine size={14} />} disabled={groups.length < 2} title={t('Merge another group into this one — or drag a group by its handle onto this one')}>{t('Merge')}</Button>}>
                      {groups.filter((o) => o.id !== g.id).map((o) => {
                        const oc = byId.get(o.coverId ?? o.items[0]?.id ?? '');
                        return <MenuItem key={o.id} onClick={() => merge(g.id, o.id)}>
                          <span className="lf-im-mergeopt"><span className="lf-im-mergeopt__thumb">{oc?.media[0] && <img src={oc.media[0].url} alt="" loading="lazy" decoding="async" />}</span>
                            <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1">{o.title}</b><span className="lf-caption">{t('Merge into this group · {items}', { items: t.plural(o.items.length, word) })}</span></span></span>
                        </MenuItem>;
                      })}
                    </DropdownMenu>
                    <DropdownMenu aria-label={t('Group actions')} width={220} trigger={<IconButton size="sm" variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('Group actions')} />}>
                      {g.mode === 'existing' && <MenuItem onClick={() => setPicking(g.id)}>{t('Change work…')}</MenuItem>}
                      <MenuItem icon={<X size={16} />} onClick={() => update((gs) => gs.filter((x) => x.id !== g.id), t('Removed the group “{title}”', { title: short(g.title) }))}>{t.ctx('Remove group (posts go to Not grouped)', 'menu')}</MenuItem>
                      <MenuItem danger onClick={() => exclude(g.items.map((x) => x.id))}>{t('Leave these posts out')}</MenuItem>
                    </DropdownMenu>
                  </div>
                </header>
                {g.items.length === 0 ? <p className="lf-im-drop"><span className="lf-onmouse">{t('Drag posts here')}</span><span className="lf-ontouch">{t('Open the ⋯ button on a post to add it here.')}</span></p> : (
                  <ul className="lf-stack" style={{ gap: 6 }}>{g.items.map((x) => {
                    const i = byId.get(x.id)!; const isCover = g.mode === 'project' && g.coverId === x.id;
                    return (
                      <li key={x.id} className="lf-im-item" data-role={g.mode !== 'post' ? x.role : undefined} draggable onDragStart={(e) => { e.dataTransfer.setData('text/x-lefa-item', x.id); e.dataTransfer.effectAllowed = 'move'; }}>
                        <GripVertical size={16} className="lf-muted lf-im-grip" aria-hidden />
                        <Checkbox aria-label={t('Select {title} to split', { title: captionTitle(i.caption, t) })} checked={checked.has(x.id)} onChange={() => setChecked((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })} />
                        {g.mode === 'project' && x.role !== 'build_log'
                          ? <button type="button" className="lf-im-item__thumb lf-im-item__thumb--pick" data-cover={isCover || undefined} aria-pressed={isCover} aria-label={isCover ? t('This post is the cover') : t('Use “{title}” as the cover', { title: captionTitle(i.caption, t) })} title={isCover ? t('This post is the cover') : t('Click to make this the cover')} onClick={() => setCover(g.id, x.id)}>
                            {i.media[0] && <img src={i.media[0].url} alt="" loading="lazy" decoding="async" />}{isCover && <span className="lf-im-item__badge">{t('Cover')}</span>}</button>
                          : <span className="lf-im-item__thumb">{i.media[0] && <img src={i.media[0].url} alt="" loading="lazy" decoding="async" />}</span>}
                        <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                          <span className="lf-row" style={{ gap: 8, minWidth: 0 }}><b className="lf-clamp1">{captionTitle(i.caption, t)}</b>{g.mode !== 'post' && x.role === 'build_log' && <Tag color="info">{t('Build log')}</Tag>}</span>
                          <span className="lf-caption">{day(t, i.takenAt)}{word === 'post' ? ` · ${t.plural(i.media.length, 'photo')}` : ''}{g.mode !== 'post' && x.role === 'build_log' ? ` · ${x.alsoGallery ? t('Goes into this group’s build log entry and the gallery') : t('Goes into this group’s build log entry, not the gallery')}` : ''}</span>
                          {g.mode !== 'post' && x.role === 'build_log' && <Checkbox label={t('Also add its photos to the gallery')} checked={x.alsoGallery} onChange={() => setAlsoGallery(g.id, x.id, !x.alsoGallery)} />}</span>
                        <span className="lf-im-item__ctl">
                        {g.mode !== 'post' && (
                          <Button size="sm" variant={x.role === 'build_log' ? 'secondary' : 'ghost'} aria-pressed={x.role === 'build_log'} leadingIcon={x.role === 'build_log' ? <Check size={14} /> : <BookOpen size={14} />}
                            title={t('Put this post in the work’s build log entry instead of the gallery')} onClick={() => setRole(g.id, x.id, x.role === 'build_log' ? plain : 'build_log')}>{x.role === 'build_log' ? t('Used as build log') : t('Use as build log')}</Button>)}
                        {g.mode !== 'post' && (
                          <NativeSelect className="lf-im-role" aria-label={t('Role')} value={x.role} onChange={(e) => setRole(g.id, x.id, e.currentTarget.value as Role)}>
                            {(['post', 'gallery', 'build_log'] as Role[]).map((r) => <option key={r} value={r}>{t(ROLE[r])}</option>)}
                          </NativeSelect>
                        )}
                        <MoveMenu groups={groups} here={g.id} onMove={(to) => move(x.id, to)} onPost={() => newGroup([x.id], 'post')} onExclude={() => exclude([x.id])} />
                        </span>
                      </li>
                    );
                  })}</ul>
                )}
              </section>
            );
          })}
          <Button variant="secondary" leadingIcon={<Plus size={16} />} onClick={() => newGroup()} style={{ alignSelf: 'flex-start' }}>{t('New group')}</Button>
        </div>
        <aside className="lf-stack" style={{ gap: 16 }}>
          <section className="lf-panel lf-stack lf-im-ungrouped" style={{ gap: 10 }} aria-label={t('Not grouped')} {...drop(null)}>
            <div className="lf-row lf-row--between"><b>{t('Not grouped · {n}', { n: ungrouped.length })}</b>{ungrouped.length > 0 && <div className="lf-row" style={{ gap: 4 }}><Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} onClick={() => eachAProject(ungrouped.map((i) => i.id))} title={t('Make a new work from each of these posts')}>{t('Make each a work')}</Button><Button size="sm" variant="ghost" onClick={() => exclude(ungrouped.map((i) => i.id))}>{t('Exclude')}</Button></div>}</div>
            {ungrouped.map((i) => (
              <div key={i.id} className="lf-im-item" draggable onDragStart={(e) => { e.dataTransfer.setData('text/x-lefa-item', i.id); }}>
                <GripVertical size={16} className="lf-muted lf-im-grip" aria-hidden />
                <span className="lf-im-item__thumb">{i.media[0] && <img src={i.media[0].url} alt="" loading="lazy" decoding="async" />}</span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{captionTitle(i.caption, t)}</b><span className="lf-caption">{day(t, i.takenAt)} · {t.plural(i.media.length, 'photo')}</span></span>
                <MoveMenu groups={groups} here={null} onMove={(to) => move(i.id, to)} onPost={() => newGroup([i.id], 'post')} onProject={() => eachAProject([i.id])} onExclude={() => exclude([i.id])} />
              </div>
            ))}
            <p className="lf-caption">{ungrouped.length ? <><span className="lf-onmouse">{t('Drag them into a group, make them a post, or leave them out. Posts left here each become a work draft of their own.')}</span><span className="lf-ontouch">{t('Use the ⋯ button to put them into a group, make them a post, or leave them out. Posts left here each become a work draft of their own.')}</span></> : t('Every post is in a group.')}</p>
            {excluded.size > 0 && <Button size="sm" variant="ghost" onClick={() => { record(t('Brought back the left-out posts')); setExcluded(new Set()); }}>{t('Bring back {items}', { items: t.plural(excluded.size, 'left-out post') })}</Button>}
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={t('Roles')}>
            <b>{t('What each role does')}</b>
            {[['Post', 'Its photos go into the gallery, and the post also becomes its own draft in the work’s Build log tab.'], ['Gallery', 'Photos added to the work gallery only.'], ['Build log', 'All of a group’s build log posts become one draft post on the work.']].map(([r, d]) => <div key={r} className="lf-stack" style={{ gap: 2 }}><span style={{ fontSize: 14 }}>{t(r!)}</span><span className="lf-caption">{t(d!)}</span></div>)}
            <p className="lf-caption"><Check size={12} style={{ verticalAlign: -2 }} /> {t('Click a photo in a group to make it the work’s cover. The cover has a coloured border.')}</p>
            <p className="lf-caption"><FileText size={12} style={{ verticalAlign: -2 }} /> {t('“Make it a post” keeps the photos together as one post draft instead of a work.')}</p>
          </section>
        </aside>
      </div>
      {error && <Alert tone="danger" title={error} />}
      <SelectionBar left={`${t.plural(live.reduce((n, g) => n + g.items.length, 0), word)} → ${[nProjects && t.plural(nProjects, 'work'), nPosts && t.plural(nPosts, 'post')].filter(Boolean).join(' · ') || t('nothing yet')}`}
        sub={ungrouped.length ? t('{items} not grouped — each becomes its own work draft', { items: t.plural(ungrouped.length, word) }) : undefined}
        back={<LinkButton href={`/studio/import/${job.id}/select`} variant="ghost">{t('Back')}</LinkButton>}
        next={<Button variant="primary" loading={busy} disabled={!live.length} onClick={() => void next()}>{t('Review works')}</Button>} />
      <PickProject key={`${picking ?? 'none'}:${pickLog}`} open={!!picking} asLog={pickLog} projects={projects} current={groups.find((g) => g.id === picking)} onClose={() => setPicking(null)}
        onPick={(pid) => { if (picking) { if (pickLog) asBuildLog(picking, pid); else patch(picking, { mode: 'existing', targetProjectId: pid }); } setPicking(null); }} />
    </div>
  );
}

function MoveMenu({ groups, here, onMove, onPost, onProject, onExclude }: { groups: G[]; here: string | null; onMove: (to: string | null) => void; onPost: () => void; onProject?: () => void; onExclude: () => void }) {
  const t = useT();
  return (
    <DropdownMenu aria-label={t('Move to')} width={260} trigger={<IconButton size="sm" variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('Move to')} />}>
      {groups.filter((g) => g.id !== here).map((g) => <MenuItem key={g.id} onClick={() => onMove(g.id)}>{t('Move to “{title}”', { title: g.title })}</MenuItem>)}
      {here && <MenuItem onClick={() => onMove(null)}>{t('Move to Not grouped')}</MenuItem>}
      <MenuSeparator />
      {onProject && <MenuItem icon={<Plus size={16} />} onClick={onProject}>{t('Make it its own work')}</MenuItem>}
      <MenuItem icon={<FileText size={16} />} onClick={onPost}>{t('Make it a post')}</MenuItem>
      <MenuItem danger onClick={onExclude}>{t('Leave it out')}</MenuItem>
    </DropdownMenu>
  );
}

// IMP-14 기존 프로젝트에 더하기
function PickProject({ open, asLog, projects, current, onClose, onPick }: { open: boolean; asLog: boolean; projects: { id: string; title: string; status: string }[]; current?: G; onClose: () => void; onPick: (id: string) => void }) {
  const [q, setQ] = useState(''); const [sel, setSel] = useState<string | null>(current?.targetProjectId ?? null); const t = useT();
  const list = projects.filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} title={asLog ? t('Use “{title}” as a build log', { title: current?.title ?? '' }) : t('Add “{title}” to a work', { title: current?.title ?? '' })} description={asLog ? t('Its posts become one build log entry (a draft post) on that work. The photos stay in that entry, not in the gallery. The work stays as it is otherwise.') : t('Its photos go into that work’s gallery and build log. The work stays as it is otherwise.')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" disabled={!sel} onClick={() => sel && onPick(sel)}>{asLog ? t('Add as build log') : t('Add to work')}</Button></>}>
      <div className="lf-stack" style={{ gap: 10 }}>
        <SearchInput value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder={t('Search your works')} showHotkey={false} aria-label={t('Search your works')} />
        {projects.length === 0 ? <p className="lf-caption">{t('You don’t have any works yet. Choose “New work” instead.')}</p> : (
          <div role="radiogroup" className="lf-stack lf-im-picklist" style={{ gap: 4 }}>
            {list.map((p) => <label key={p.id} className="lf-im-pick" data-on={sel === p.id || undefined}><Radio name="target" checked={sel === p.id} onChange={() => setSel(p.id)} /><span className="lf-stack" style={{ gap: 2 }}><b>{p.title}</b><span className="lf-caption">{t(p.status[0]!.toUpperCase() + p.status.slice(1))}</span></span></label>)}
            {list.length === 0 && <p className="lf-caption">{t('No works match.')}</p>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
