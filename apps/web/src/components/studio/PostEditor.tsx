import { ArrowLeft, Box, CheckCircle2, Film, GripVertical, ImagePlus, Maximize2, Plus, X } from 'lucide-react';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Breadcrumb, Button, Field, NativeSelect, SegmentedControl, Switch, Tab, TabList, TabPanel, Tabs, Textarea } from 'ultima-ds';
import { savePost, type ActionState } from '@/actions/studio';
import { CreatorAvatar } from '@/components/CreatorChip';
import Link from '@/components/Link';
import { PostCard } from '@/components/PostCard';
import { Tag } from '@/ui';
import { viewerRef, type FeedPostData, type MediaRef } from '@api/lib/view';
import { useT } from '@/lib/i18n';
import { ModelPreview, type Background, type PreviewHandle } from './ModelPreview';
import { useUnsavedGuard } from './UnsavedGuard';
import '@/styles/rd-studio.css';

type Version = { id: string; number: number; label: string; partCount: number | null; isCurrent: boolean };
type ProjectOpt = { id: string; title: string; cover: string | null; versions: Version[]; has3d: boolean };
type Camera = { position: [number, number, number]; target: [number, number, number]; fov: number };
type Preset = { camera?: Camera; posterMediaId?: string; background?: Background; allowAnnotations: boolean; showPartInfo: boolean };
type Initial = { id: string; kind: string; body: string; visibility: string; projectId: string | null; revisionId: string | null; preset: Preset | null; poster: MediaRef | null; media: MediaRef[] } | null;
type Viewer = { id: string; handle: string | null; displayName: string; avatarKey: string | null };

// 사진 · 동영상 한 칸: 이미 올린 것(keep) 또는 새로 고른 파일(new)
type Item = { key: string; keep: MediaRef } | { key: string; file: File; url: string; video: boolean; duration: number | null };
const isNew = (i: Item): i is Extract<Item, { file: File }> => 'file' in i;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,.mov,video/webm';
const fmt = (s: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);

function readDuration(url: string): Promise<number | null> {
  return new Promise((done) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null); v.onerror = () => done(null); v.src = url; });
}

const KINDS = ['progress', 'showcase', 'general'];

/** presetKind · presetMedia: 새 글을 미리 채워 연다 (Media Lab 내보내기 패널의 "Write a … post" — 결과가 이미 붙은 초안. 공개는 사용자가 누를 때까지 하지 않는다) */
export function PostEditor({ initial, projects, presetProject, presetKind, presetMedia, viewer }: { initial: Initial; projects: ProjectOpt[]; presetProject?: string; presetKind?: string | null; presetMedia?: MediaRef | null; viewer: Viewer }) {
  const t = useT();
  const [state, action, pending] = useActionState((s: ActionState, f: FormData) => savePost(initial?.id ?? null, s, f), undefined);
  const [kind, setKind] = useState(initial?.kind ?? (presetKind && KINDS.includes(presetKind) ? presetKind : 'progress'));
  const [body, setBody] = useState(initial?.body ?? '');
  const [visibility, setVisibility] = useState(initial?.visibility && initial.visibility !== 'draft' ? initial.visibility : 'public');
  const [items, setItems] = useState<Item[]>(() => (initial?.media ?? (presetMedia ? [presetMedia] : [])).map((m) => ({ key: m.id, keep: m })));
  const [projectId, setProjectId] = useState(initial?.projectId ?? presetProject ?? '');
  const project = projects.find((p) => p.id === projectId) ?? null;
  const defaultVersion = (p: ProjectOpt | null) => p?.versions.find((v) => v.isCurrent)?.id ?? p?.versions[0]?.id ?? '';
  const [revisionId, setRevisionId] = useState(initial ? initial.revisionId ?? '' : defaultVersion(project));
  const version = project?.versions.find((v) => v.id === revisionId) ?? null;
  const [camera, setCamera] = useState<Camera | null>(initial?.preset?.camera ?? null);
  const [poster, setPoster] = useState<{ url: string; data?: string; id?: string } | null>(initial?.poster ? { url: initial.poster.url, id: initial.poster.id } : null);
  const [background, setBackground] = useState<Background>(initial?.preset?.background ?? 'studio_light');
  const [allow3d, setAllow3d] = useState(initial?.preset?.allowAnnotations ?? true);
  const [partInfo, setPartInfo] = useState(initial?.preset?.showPartInfo ?? true);
  const [tab, setTab] = useState('feed');
  const stage = useRef<PreviewHandle>(null); const input = useRef<HTMLInputElement>(null); const drag = useRef<number | null>(null);
  // 저장 안 한 바뀐 것 (04-04): 처음 모습과 지금을 견준다
  const snapshot = JSON.stringify({ kind, body, visibility, items: items.map((i) => i.key), projectId, revisionId, camera, poster: poster?.url ?? null, background, allow3d, partInfo });
  const first = useRef(snapshot);
  const guard = useUnsavedGuard(snapshot !== first.current);
  // 오류는 화면 위에 뜬다 — 휴대폰은 저장 단추가 아래에 있으니 보이는 곳으로 올린다
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state?.error) { guard.done(); errorBox.current?.scrollIntoView({ block: 'nearest' }); } }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => items.forEach((i) => isNew(i) && URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (list: FileList | null) => {
    const files = Array.from(list ?? []).slice(0, 10 - items.length);
    const next = await Promise.all(files.map(async (file) => { const url = URL.createObjectURL(file); const video = file.type.startsWith('video/'); return { key: url, file, url, video, duration: video ? await readDuration(url) : null }; }));
    setItems((cur) => [...cur, ...next].slice(0, 10));
  };
  const move = (from: number, to: number) => setItems((cur) => { const n = [...cur]; const [x] = n.splice(from, 1); n.splice(to, 0, x!); return n; });
  const pickProject = (id: string) => { setProjectId(id); setRevisionId(defaultVersion(projects.find((p) => p.id === id) ?? null)); setCamera(null); };

  // 폼을 보낼 때: 순서대로 새 파일을 붙이고, 남긴 것 · 순서 · 동영상 길이를 함께
  const submit = (vis: string) => (f: FormData) => {
    guard.markSaving();
    f.set('visibility', vis); f.set('kind', kind); f.delete('photos'); f.delete('keep'); f.delete('order');
    let n = 0;
    for (const i of items) {
      if (isNew(i)) { f.append('photos', i.file); if (i.duration) f.set(`duration:${n}`, String(i.duration)); f.append('order', `new:${n++}`); }
      else { f.append('keep', i.keep.id); f.append('order', `keep:${i.keep.id}`); }
    }
    return action(f);
  };

  // 미리보기용 게시물 모양
  const preview: FeedPostData = useMemo(() => ({
    id: initial?.id ?? 'preview', kind: kind as FeedPostData['kind'], body, createdAt: new Date().toISOString(), editedAt: null, origin: null, author: viewerRef(viewer),
    media: items.map((i) => (isNew(i) ? { id: i.key, url: i.video ? (poster?.url ?? '') : i.url, width: null, height: null, kind: i.video ? 'video' : 'image', credit: null } : i.keep)).filter((m) => m.url),
    project: project ? { id: project.id, title: project.title, kind: 'showcase', cover: project.cover ? { id: 'cover', url: project.cover, width: null, height: null, kind: 'image', credit: null } : null, partCount: version?.partCount ?? null } : null,
    revision: version ? { id: version.id, number: version.number, label: version.label, status: 'ready', capabilities: { view3d: true, partSelection: true, poses: false }, isCurrent: version.isCurrent } : null,
    has3d: !!version, likes: 0, comments: 0, liked: false, saved: false, authorFollowed: false, topComment: null,
  }), [initial?.id, kind, body, viewer, items, project, version, poster?.url]);

  const editing = !!initial && initial.visibility !== 'draft';
  return (
    <form action={submit(visibility)} className="lf-pe">
      {guard.dialog}
      <div className="lf-row lf-row--between lf-row--wrap lf-pe__head">
        <Breadcrumb items={[{ label: t('Posts'), href: '/studio/posts' }, { label: initial ? t('Edit post') : t('New post') }]} />
        {/* 휴대폰: ← 제목 (작품 편집과 같다). 공개 범위 · 저장 단추는 아래 고정 막대 */}
        <div className="lf-se__mhead"><Link href="/studio/posts" aria-label={t('Back to posts')} className="lf-iconlink"><ArrowLeft size={20} /></Link><b className="lf-clamp1">{initial ? t('Edit post') : t('New post')}</b></div>
        <div className="lf-row lf-pe__actions">
          <NativeSelect aria-label={t('Who can see it')} value={visibility} onChange={(e) => setVisibility(e.target.value)}><option value="public">{t('Public')}</option><option value="followers">{t('Followers')}</option><option value="private">{t('Only me')}</option></NativeSelect>
          <Button type="submit" variant="secondary" formAction={submit('draft')} disabled={pending}>{t('Save draft')}</Button>
          <Button type="submit" variant="primary" loading={pending}>{editing ? t('Save') : t('Publish')}</Button>
        </div>
      </div>
      {state?.error && <div ref={errorBox}><Alert tone="danger" title={t(state.error)} /></div>}
      <div className="lf-pe__grid">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-stack lf-se__card" aria-label={t.ctx('Post', 'noun')} data-tutorial="post-text">
            <h2 className="lf-h2">{t.ctx('Post', 'noun')}</h2>
            <Field label={t('Type')}><div><SegmentedControl aria-label={t('Post type')} value={kind} onValueChange={setKind} options={[{ value: 'progress', label: t('Progress') }, { value: 'showcase', label: t('Showcase') }, { value: 'general', label: t('General') }]} /></div></Field>
            <Field label={t.ctx('Text', 'post')}><Textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={5000} placeholder={kind === 'progress' ? t('What did you build today? What are you stuck on?') : t('Tell people about it.')} /></Field>
            <div className="lf-stack" style={{ gap: 6 }}>
              <span className="lf-se__label">{t('Images & video')}</span>
              <div className="lf-pe__media">
                {items.map((i, n) => (
                  <figure key={i.key} className="lf-thumb lf-pe__shot" draggable onDragStart={() => { drag.current = n; }} onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); if (drag.current !== null && drag.current !== n) move(drag.current, n); drag.current = null; }}>
                    {isNew(i) ? (i.video ? <video src={i.url} muted /> : <img src={i.url} alt="" />) : i.keep.kind === 'video' ? <video src={i.keep.url} muted /> : <img src={i.keep.url} alt="" />}
                    {n === 0 && <span className="lf-pill" style={{ left: 6, top: 6 }}>{t('Cover')}</span>}
                    {(isNew(i) ? i.video : i.keep.kind === 'video') && <span className="lf-pill lf-pe__dur"><Film size={12} />{isNew(i) ? fmt(i.duration) : t('Video')}</span>}
                    <span className="lf-pe__grip" aria-hidden><GripVertical size={14} /></span>
                    <button type="button" className="lf-overlay-btn" aria-label={t.ctx('Remove', 'list')} onClick={() => setItems(items.filter((x) => x.key !== i.key))}><X size={14} /></button>
                  </figure>
                ))}
                {items.length < 10 && <button type="button" className="lf-pe__shot lf-se__add" onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files); }}><Plus size={16} /><span>{t('Add')}</span></button>}
              </div>
              <span className="lf-caption">{t('Drag to reorder · the first one is the cover · photos up to 20 MB, MP4, MOV or WebM up to 100 MB')}</span>
              <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
            </div>
            <Field label={t('Linked work')} optional helper={t('Linking a work shows it under the post and in its build log.')}>
              <NativeSelect name="projectId" value={projectId} onChange={(e) => pickProject(e.target.value)}><option value="">{t('None')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</NativeSelect>
            </Field>
          </section>

          <section className="lf-panel lf-stack lf-se__card" aria-label={t('Attach 3D model')}>
            <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
              <div><h2 className="lf-h2">{t('Attach 3D model')}</h2><p className="lf-caption">{t('Pick one of your works, then the version to show.')}</p></div>
              {version ? <Tag color="success" dot>{t('Ready')}</Tag> : null}
            </div>
            <div className="lf-two-col" style={{ gap: 16 }}>
              <Field label={<span className="lf-pe__step"><b>1</b>{t('Work')}</span>}>
                <NativeSelect value={projectId} onChange={(e) => pickProject(e.target.value)} aria-label={t('Work that has the model')}><option value="">{t('Choose a work')}</option>{projects.filter((p) => p.versions.length).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</NativeSelect>
              </Field>
              <Field label={<span className="lf-pe__step"><b>2</b>{t('Model version')}</span>}>
                <NativeSelect name="revisionId" value={revisionId} onChange={(e) => { setRevisionId(e.target.value); setCamera(null); }} disabled={!project?.versions.length} aria-label={t('Model version')}>
                  <option value="">{t('Don’t attach a model')}</option>{project?.versions.map((v) => <option key={v.id} value={v.id}>v{v.number}{v.isCurrent ? ` · ${t('current')}` : ''}{v.label ? ` — ${v.label}` : ''}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <div className="lf-pe__loaded" data-on={!!version || undefined}>
              <span className="lf-pe__step"><b>3</b></span>
              {version ? <CheckCircle2 size={16} className="lf-success-text" /> : <Box size={16} className="lf-muted" />}
              <div><div className="lf-se__rowtitle">{version ? t('Model loaded · {parts} · you can show it', { parts: t.plural(version.partCount ?? 0, 'part') }) : project && !project.versions.length ? t('This work has no 3D model ready yet') : t('No model attached')}</div>
                <div className="lf-caption">{t('Showing the model does not share the source file. Downloads follow the work settings.')}</div></div>
            </div>
          </section>

          {version && (
            <section className="lf-panel lf-stack lf-se__card" aria-label={t('3D settings')}>
              <div><h2 className="lf-h2">{t('3D settings')}</h2><p className="lf-caption">{t('How the model opens in the feed and in 3D focus.')}</p></div>
              <ModelPreview key={version.id} revisionId={version.id} background={background} camera={camera} handle={stage} height={300} edgesControl>
                <button type="button" className="lf-mp__btn" onClick={() => { const c = stage.current?.camera(); if (c) setCamera(c as Camera); }}><Maximize2 size={14} />{camera ? t('Update default view') : t('Use this view as default')}</button>
              </ModelPreview>
              <input type="hidden" name="camera" value={camera ? JSON.stringify(camera) : ''} />
              <div className="lf-row lf-row--between lf-row--wrap">
                <div className="lf-row" style={{ gap: 12 }}>
                  <span className="lf-thumb lf-pe__poster">{poster ? <img src={poster.url} alt={t('Poster')} /> : <ImagePlus size={16} className="lf-muted" />}</span>
                  <div><div className="lf-se__rowtitle">{t('Poster image')}</div><div className="lf-caption">{t('Shown in the feed until someone opens 3D')}</div></div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => { const d = stage.current?.snapshot(); if (d) setPoster({ url: d, data: d }); }}>{t('Use current view')}</Button>
                <input type="hidden" name="poster" value={poster?.data ?? ''} />
                <input type="hidden" name="posterMediaId" value={poster?.id ?? ''} />
              </div>
              <div className="lf-se__row"><div className="lf-se__rowtitle">{t('Background')}</div><div className="lf-se__rowctl">
                <NativeSelect name="background" value={background} onChange={(e) => setBackground(e.target.value as Background)} aria-label={t('Background')}><option value="studio_light">{t('Studio light')}</option><option value="studio_dark">{t('Studio dark')}</option><option value="transparent">{t('Transparent')}</option></NativeSelect></div></div>
              <div className="lf-se__row"><div><div className="lf-se__rowtitle">{t('Allow 3D comments')}</div><div className="lf-caption">{t('Others can pin comments on the model')}</div></div><div className="lf-se__rowctl"><Switch checked={allow3d} onChange={(e) => setAllow3d(e.target.checked)} aria-label={t('Allow 3D comments')} /></div></div>
              <div className="lf-se__row"><div><div className="lf-se__rowtitle">{t('Show part info')}</div><div className="lf-caption">{t('Part names and IDs when someone selects a brick')}</div></div><div className="lf-se__rowctl"><Switch checked={partInfo} onChange={(e) => setPartInfo(e.target.checked)} aria-label={t('Show part info')} /></div></div>
              <input type="hidden" name="allowAnnotations" value={allow3d ? 'on' : 'off'} />
              <input type="hidden" name="showPartInfo" value={partInfo ? 'on' : 'off'} />
            </section>
          )}
        </div>

        <aside className="lf-panel lf-stack lf-pe__preview" aria-label={t('Preview')} style={{ gap: 12 }}>
          <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Preview')}</h2>
          <Tabs value={tab} defaultValue="feed" onValueChange={setTab}>
            <TabList aria-label={t('Preview as')}><Tab value="feed">{t('Feed card')}</Tab><Tab value="detail">{t('Post detail')}</Tab><Tab value="focus">{t('3D focus')}</Tab></TabList>
            {/* 미리보기는 고른 탭의 패널 안에 (탭의 aria-controls가 가리키는 곳) */}
            <TabPanel value={tab} style={{ paddingTop: 12 }}>
              <div inert className="lf-pe__frame">
                {tab === 'feed' && <PostCard p={preview} viewerId={viewer.id} />}
                {tab === 'detail' && (
                  <article className="lf-pe__detail">
                    <div className="lf-row" style={{ gap: 8 }}><CreatorAvatar c={preview.author} size="sm" /><b style={{ fontWeight: 500 }}>{preview.author.displayName}</b><Tag color="neutral">{t(kind[0]!.toUpperCase() + kind.slice(1))}</Tag></div>
                    {preview.media[0] && <img src={preview.media[0].url} alt="" className="lf-pe__hero" />}
                    {preview.media.length > 1 && <div className="lf-pe__thumbs">{preview.media.slice(1, 5).map((m) => <img key={m.id} src={m.url} alt="" />)}</div>}
                    <p style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{body || <span className="lf-caption">{t('Your text shows here.')}</span>}</p>
                    {project && <div className="lf-pe__proj"><span className="lf-thumb" style={{ width: 40, height: 30 }}>{project.cover && <img src={project.cover} alt="" />}</span><div><b style={{ fontWeight: 500, fontSize: 13 }}>{project.title}</b><div className="lf-caption">{version ? `v${version.number} · ${t.plural(version.partCount ?? 0, 'part')}` : t('Linked work')}</div></div></div>}
                  </article>
                )}
                {tab === 'focus' && (
                  <div className="lf-pe__focus" data-bg={background}>
                    {poster ? <img src={poster.url} alt="" /> : <span className="lf-caption">{version ? t('Use “Use current view” to set what people see first') : t('Attach a 3D model to preview 3D focus')}</span>}
                    {version && <span className="lf-pill lf-pe__focuspill"><Box size={12} />v{version.number} · {allow3d ? t('3D comments on') : t('3D comments off')}</span>}
                  </div>
                )}
              </div>
            </TabPanel>
          </Tabs>
          <p className="lf-caption">{t('Switch the preview to check Post detail and 3D focus.')}</p>
        </aside>
      </div>
    </form>
  );
}
