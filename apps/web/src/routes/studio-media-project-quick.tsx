// Media Lab v2 · Quick Create (D4 MLQ01 · MLQ02 · MLM02, /studio/media/projects/:id/quick). 주인만 (남의 것 · 없는 것은 404). MEDIA_LAB_V2가 꺼져 있으면 404.
// 미리보기(evaluate) 옆에 짧은 편집 목록: 템플릿 · 목적(Blank 포함) · 비율 · 길이 · 작품 정보 글자(크기 직접 입력) · 배경 · 음원 · 스토리보드(장면 더하기 · 지우기 · 길이 · 설정). 편집은 스냅샷 동작(media-quick · ops),
// 되돌리기 · 다시 하기는 history, 저장은 자동(Saved · Saving · Conflict). 화면 전체 — Studio 사이드바 없이 (편집기와 같은 자리)
// 휴대폰(≤ 760px, MLM02): 미리보기 · 템플릿 줄 · Format · Length · Scenes · Text · Music 줄(아래 시트) · 아래 고정 Export
import {
  ArrowLeft, Box as BoxIcon, ChevronRight, Cloud, CloudAlert, Grid3x3, Info, Loader2, Pencil, Redo2, SlidersHorizontal, Undo2, Upload, Scan,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Button, Chip, Dialog, Field, IconButton, Input, NativeSelect, Switch, useToast } from '@/ui';
import { renameMediaProject, setMediaProjectMode } from '@/actions/media-projects';
import { saveMediaProjectAsCopy } from '@/actions/media-project-save';
import Link from '@/components/Link';
import { ChangeTemplateDialog } from '@/components/media/quick/ChangeTemplate';
import { DetailSpots } from '@/components/media/quick/DetailSpots';
import { QuickMedia } from '@/components/media/quick/QuickMedia';
import { SizeInput, sizeSource } from '@/components/media/quick/SizeInput';
import { Storyboard } from '@/components/media/quick/Storyboard';
import { QuickPreview, type PreviewHandle, type QuickFile } from '@/components/media/quick/QuickPreview';
import { useQuickProject, type QuickProject } from '@/components/media/quick/useQuickProject';
import { PURPOSE_NAME, previewOf } from '@/components/media/Templates';
import { BrandApply, BrandContext } from '@/components/media/BrandApply';
import { FrontPicker, frontSideName } from '@/components/media/FrontPicker';
import { StylePicker, useStylePick } from '@/components/media/StylePicker';
import { apiClientLoader } from '@/lib/api';
import { useMediaOpened } from '@/lib/events';
import { useT, type T } from '@/lib/i18n';
import { ASPECT_INFO, BACKGROUNDS, BG_NAME } from '@/lib/media/labels';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import {
  QUICK_BACKGROUNDS, QUICK_BINDINGS, QUICK_LENGTHS, backgroundOf, lengthSeconds, musicOf, setAspect, setBackground, setFrontSide, setLength, setMusic, setShown, setWork, shownBindings, type QuickBinding,
} from '@api/lib/media-quick';
import { PROJECTS_MAX } from '@api/lib/media-project-config';
import {
  MEDIA_TEMPLATES, detailSlots, findTemplate, modelFacts, sortedScenes, type Bounds, type MediaAspect, type MediaTemplateSlug, type ModelFacts, type ModelInfo, type OpError, type OpResult, type ProjectSnapshot,
} from '@api/lib/media-scene';
import { findStyle, styleOf, suggestStyle, type StyleSlug } from '@api/lib/media-scene/style';
import { assemblyRegion, canSetVisualBuild, setVisualBuild } from '@api/lib/media-scene/visual-build';
import { visualBuildOf } from '@api/lib/media-scene/templates';
import type { load } from '@api/loaders/studio-media-project-quick';
import '@/styles/media-quick.css';
import '@/styles/media-ending.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-quick');
export { HydrateFallback } from '@/components/PageLoading';
// 레이아웃 밖의 화면이라 오류(404)를 여기서 받는다 — 루트까지 올라가 문서 전체를 다시 그리지 않게
export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
export const meta = () => studioTitle('Quick Create');

const ASPECTS: MediaAspect[] = ['9:16', '4:5', '1:1', '16:9'];
const BINDING_NAME: Record<QuickBinding, string> = { title: 'Work name', creator: 'Creator name', 'part-count': 'Parts count', dimensions: 'Size' };
const OP_ERROR: Record<OpError, string> = {
  'not-found': 'That part of the video is gone. Reload the page.', locked: 'That part is locked in the Advanced editor.', overlap: 'That would overlap something else in the video.',
  'too-short': 'That’s too short for the scenes in this video.', 'too-long': 'Videos can be up to 60 seconds.', 'out-of-range': 'That doesn’t fit in this video.',
  'clips-past-end': 'Some text or music would fall off the end. Make it shorter in the Advanced editor first.', 'last-scene': 'A video needs at least one scene.',
};

function useNarrow() {
  const [n, setN] = useState(false);
  useEffect(() => { const q = matchMedia('(max-width: 760px)'); const f = () => setN(q.matches); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  return n;
}

export default function QuickCreate() {
  const d = useLoaderData<typeof clientLoader>();
  useMediaOpened(d.project.id); // 퍼널: 열기 · 다시 열기
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const q = useQuickProject(d.project.id, d.snapshot, d.revision);
  const s = q.snapshot;
  const narrow = useNarrow();
  const preview = useRef<PreviewHandle>(null);
  const [title, setTitle] = useState(d.project.title);
  const [switchTo, setSwitchTo] = useState<MediaTemplateSlug | 'blank' | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  // 불러온 모델 정보 (디렉터 템플릿의 디테일 고르기 · 템플릿 바꾸기) — 미리보기가 불러온 것 그대로
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const facts = useMemo(() => modelFacts(info), [info]);
  const [renaming, setRenaming] = useState(false);
  const [view, setView] = useState({ safeZone: true, grid: false });
  const files = d.files as Record<string, QuickFile>;
  const base = `/studio/media/projects/${d.project.id}`;
  // Quick으로 열었다 — 다음에 프로젝트를 열면 Quick이 먼저 (revision을 올리지 않는다)
  useEffect(() => { if (d.project.mode !== 'quick') void setMediaProjectMode(d.project.id, 'quick'); }, [d.project.id, d.project.mode]);

  /** 편집 하나 — 안 되면 이유를 알린다 */
  const edit = (op: (x: ProjectSnapshot) => OpResult, key?: string) => {
    const r = q.apply(op, key);
    if (!r.ok) toast({ title: t(OP_ERROR[r.reason]), tone: 'danger' });
  };
  /** 다른 화면으로: 저장을 끝낸 뒤 */
  const leave = async (href: string) => { await q.flush(); router.push(href); };

  const switchTemplate = (next: ProjectSnapshot) => {
    const tpl = findTemplate(next.templateSlug ?? '');
    q.apply(() => ({ ok: true, snapshot: next }));
    setSwitchTo(null); preview.current?.seek(0);
    toast({ title: tpl ? t('Switched to {name}', { name: t(tpl.name) }) : t('Started again from one plain scene'), tone: 'success', action: { label: t('Undo'), onClick: () => q.undo() } });
  };
  const copyFirst = async (next: ProjectSnapshot) => {
    await q.flush();
    const r = await saveMediaProjectAsCopy(d.project.id, s);
    if (!r.ok) { toast({ title: r.error ? t(r.error, { n: PROJECTS_MAX }) : t('The copy wasn’t made. Try again.'), tone: 'danger' }); return; }
    toast({ title: t('Copy saved. You can find it in Media.'), tone: 'success' });
    switchTemplate(next);
  };

  // 스타일 (영상 연출 3.3): 작품 분류 · 태그 · 부품 수 · 목적에서 고른 제안, 고르면 미리보기를 처음으로 + 되돌리기 토스트
  const suggested = suggestStyle({ ...d.styleHints, partCount: d.project.model?.parts ?? s.work.partCount, hasSteps: d.project.model?.steps ?? null,
    title: d.project.model?.title ?? s.work.title, purpose: findTemplate(s.templateSlug ?? '')?.purpose ?? null })?.style ?? null;
  const style = useStylePick(s, (op) => q.apply(op), (slug) => {
    preview.current?.seek(0);
    toast({ title: slug ? t('Style: {name}', { name: t(findStyle(slug)!.name) }) : t('Style removed'), tone: 'success', action: { label: t('Undo'), onClick: () => q.undo() } });
  });

  const onModel = (b: Bounds | null, i?: ModelInfo | null) => { setBounds(b); setInfo(i ?? null); };
  /** 디테일 켜기 · 끄기 · 바꾸기: 이미 계산한 결과 하나 (되돌리기 한 단계) */
  const applyResult = (r: OpResult) => edit(() => r);
  const p = {
    t, q, s, d, files, edit, leave, base, title, preview, view, setView, bounds, onModel, facts, applyResult, modelLoading: !!d.project.model && d.project.model.state === 'ready' && !info, rename: () => setRenaming(true),
    pick: (slug: MediaTemplateSlug | 'blank') => { if (slug !== (s.templateSlug ?? 'blank')) setSwitchTo(slug); },
    suggested, pickStyle: style.pick,
  };
  return (
    <BrandContext.Provider value={{ projectId: d.project.id, presets: d.brands }}>
    <div className="lf-mq" data-narrow={narrow || undefined}>
      {narrow ? <Phone {...p} /> : <Desktop {...p} />}
      {style.dialog}
      <ChangeTemplateDialog snapshot={s} target={switchTo} changes={q.changes} hasBuildSteps={!!d.project.model?.steps} model={info}
        onCancel={() => setSwitchTo(null)} onSwitch={switchTemplate} onCopyFirst={copyFirst} />
      {renaming && <RenameDialog t={t} title={title} onClose={() => setRenaming(false)} onSave={async (name) => {
        await q.flush();
        const r = await renameMediaProject(d.project.id, name, q.history.baseRevision);
        if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
        q.rebase(r.revision); setTitle(name); setRenaming(false);
      }} />}
      {q.state === 'conflict' && (
        <div className="lf-mq-conflict" role="alert">
          <CloudAlert size={18} aria-hidden />
          <span>{t('This project was changed somewhere else. Your last edits here weren’t saved.')}</span>
          <Button size="sm" variant="primary" onClick={q.useLatest}>{t('Load the latest')}</Button>
        </div>
      )}
    </div>
    </BrandContext.Provider>
  );
}

type P = {
  t: T; q: QuickProject; s: ProjectSnapshot; d: ReturnType<typeof useLoaderData<typeof clientLoader>>; files: Record<string, QuickFile>;
  edit: (op: (x: ProjectSnapshot) => OpResult, key?: string) => void; leave: (href: string) => Promise<void>; base: string; title: string;
  preview: React.RefObject<PreviewHandle | null>; view: { safeZone: boolean; grid: boolean }; setView: (v: { safeZone: boolean; grid: boolean }) => void;
  pick: (slug: MediaTemplateSlug | 'blank') => void; rename: () => void; bounds: Bounds | null; onModel: (b: Bounds | null, i?: ModelInfo | null) => void;
  suggested: StyleSlug | null; pickStyle: (slug: StyleSlug | null) => void;
  facts: ModelFacts | null; applyResult: (r: OpResult) => void; modelLoading: boolean;
};

function SaveState({ t, q }: Pick<P, 't' | 'q'>) {
  const [icon, label] = q.state === 'saving' ? [<Loader2 key="i" size={16} className="lf-spin" aria-hidden />, t('Saving…')]
    : q.state === 'conflict' ? [<CloudAlert key="i" size={16} aria-hidden />, t('Not saved · changed elsewhere')]
    : q.state === 'error' ? [<CloudAlert key="i" size={16} aria-hidden />, t('Not saved')]
    : [<Cloud key="i" size={16} aria-hidden />, t('Saved')];
  return (
    <span className="lf-mq-save" role="status" data-state={q.state}>{icon}<span>{label}</span>
      {q.state === 'error' && <Button size="sm" variant="ghost" onClick={q.retry}>{t('Try again')}</Button>}
    </span>
  );
}

function UndoRedo({ t, q }: Pick<P, 't' | 'q'>) {
  return <>
    <IconButton aria-label={t('Undo')} variant="ghost" icon={<Undo2 size={18} />} disabled={!q.canUndo} onClick={q.undo} />
    <IconButton aria-label={t('Redo')} variant="ghost" icon={<Redo2 size={18} />} disabled={!q.canRedo} onClick={q.redo} />
  </>;
}

/**
 * 템플릿 카드 (그림은 실제 렌더 — Templates.tsx와 같은 것). 조립 소개(Assembly Preview)는 파일에 실제 조립 단계가 있을 때만 고를 수 있다 —
 * 없으면 누를 수 없고 이유를 적는다 (순서를 만들지 않는다)
 */
function TemplateCards({ t, s, d, pick, row }: Pick<P, 't' | 's' | 'd' | 'pick'> & { row?: boolean }) {
  const noSteps = !d.project.model?.steps;
  return (
    <ul className="lf-mq-tpls" data-row={row || undefined} aria-label={t('Templates')}>
      {MEDIA_TEMPLATES.map((tpl) => {
        const img = previewOf(tpl.slug, 'card'); const on = s.templateSlug === tpl.slug;
        const off = !on && tpl.needs.some((n) => n.kind === 'build-steps' && !n.optional) && noSteps;
        const why = `mq-tpl-why-${tpl.slug}`;
        return (
          <li key={tpl.slug}>
            <button type="button" className="lf-mq-tpl" aria-pressed={on} disabled={off} aria-describedby={off ? why : undefined} data-slug={tpl.slug} onClick={() => pick(tpl.slug)}>
              <span className="lf-mq-tpl__shot">{img && <img src={img} alt="" loading="lazy" width={540} height={675} />}</span>
              <b>{t(tpl.name)}</b>
              {off ? <span className="lf-caption" id={why}>{t('Needs build steps in the file')}</span> : !row && <span className="lf-caption">{t(tpl.tagline)}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "Show a visual build (not the real order)" (영상 연출 3.5): 실제 조립 단계가 없는 모델의 조립 장면 — 끄면(기본) 외관 몽타주, 켜면 아래 → 위로 쌓기.
 * 바꾸면 미리보기를 그 자리 처음으로 + 되돌리기 토스트. 단계가 있는 파일 · 조립 장면이 없는 템플릿에는 보이지 않는다
 */
function VisualBuild({ t, s, d, edit, preview, q }: Pick<P, 't' | 's' | 'd' | 'edit' | 'preview' | 'q'>) {
  const { toast } = useToast();
  if (!d.project.model || !canSetVisualBuild(s, !!d.project.model.steps)) return null;
  const on = visualBuildOf(s);
  return (
    <div className="lf-stack lf-mq-visual" style={{ gap: 4 }}>
      <Switch label={t('Show a visual build (not the real order)')} checked={on} aria-describedby="mq-visual-why" data-testid="visual-build" onChange={(e) => {
        const next = e.currentTarget.checked;
        edit((x) => setVisualBuild(x, next));
        const at = assemblyRegion(s)?.scenes[0]; if (at) preview.current?.seek(at.startFrame);
        toast({ title: next ? t('Visual build on') : t('Visual build off'), tone: 'success', action: { label: t('Undo'), onClick: () => q.undo() } });
      }} />
      <span className="lf-caption" id="mq-visual-why">{on ? t('Bricks land from the bottom up. Your file has no build steps, so this shows the look, not the real order.')
        : t('Your file has no build steps, so this part shows the outside of the model instead of a made-up build.')}</span>
    </div>
  );
}

/** 디테일 칸 (디렉터 템플릿만) — 고르면 미리보기를 그 장면 처음으로 */
function Spots({ s, facts, modelLoading, applyResult, preview }: Pick<P, 's' | 'facts' | 'modelLoading' | 'applyResult' | 'preview'>) {
  return <DetailSpots s={s} facts={facts} loading={modelLoading} apply={applyResult} onScene={(f) => preview.current?.seek(f)} />;
}

function AspectPicker({ t, s, edit }: Pick<P, 't' | 's' | 'edit'>) {
  return (
    <div className="lf-mq-chips" role="group" aria-label={t('Aspect ratio')}>
      {ASPECTS.map((a) => <Chip key={a} selected={s.aspect === a} onClick={() => edit((x) => setAspect(x, a))}>{a} · {t(ASPECT_INFO[a].name)}</Chip>)}
    </div>
  );
}
function LengthPicker({ t, s, edit }: Pick<P, 't' | 's' | 'edit'>) {
  const now = lengthSeconds(s);
  return (
    <div className="lf-mq-chips" role="group" aria-label={t('Length')}>
      {QUICK_LENGTHS.map((n) => <Chip key={n} selected={now === n} onClick={() => edit((x) => setLength(x, n))}>{t('{n} s', { n })}</Chip>)}
      {!(QUICK_LENGTHS as readonly number[]).includes(now) && <Chip selected disabled>{t('{n} s', { n: now })}</Chip>}
    </div>
  );
}

/** 작품 정보 글자: 이름 · 창작자 이름 고치기 + 영상에 보일지 */
function TextFields({ t, s, q, edit, d, bounds, compact }: Pick<P, 't' | 's' | 'q' | 'edit' | 'd' | 'bounds'> & { compact?: boolean }) {
  const shown = shownBindings(s);
  const has = { title: !!s.work.title, creator: !!s.work.creator, 'part-count': !!s.work.partCount, dimensions: sizeSource(s, bounds) !== 'none' } satisfies Record<QuickBinding, boolean>;
  return (
    <div className="lf-stack" style={{ gap: 10 }}>
      <Field label={t('Work name')}><Input value={s.work.title ?? ''} maxLength={120} onChange={(e) => { const v = e.currentTarget.value; edit((x) => setWork(x, { title: v }), 'work-title'); }} placeholder={d.project.model?.title ?? ''} /></Field>
      <Field label={t('Creator name')}><Input value={s.work.creator ?? ''} maxLength={120} onChange={(e) => { const v = e.currentTarget.value; edit((x) => setWork(x, { creator: v }), 'work-creator'); }} /></Field>
      <ul className="lf-mq-shows" aria-label={t('Show in the video')}>
        {QUICK_BINDINGS.map((b) => (
          <li key={b}>
            <Switch label={t(BINDING_NAME[b])} checked={shown[b]} onChange={(e) => { const on = e.currentTarget.checked; edit((x) => setShown(x, b, on)); }} />
            {b === 'dimensions' ? <SizeInput s={s} bounds={bounds} edit={edit} {...(compact ? { compact } : {})} />
              : !has[b] && <span className="lf-caption">{b === 'part-count' ? t('Not known for this file.') : t('Empty. Type it in above to show it.')}</span>}
          </li>
        ))}
      </ul>
      {/* 브랜드 프리셋 (ML-105): 색 · 글자 모양 · 로고 · 끝맺는 말을 한 번에 */}
      <BrandApply snapshot={s} compact={compact} run={(f) => q.apply(f)} />
    </div>
  );
}

function MusicPicker({ t, s, edit, files }: Pick<P, 't' | 's' | 'edit' | 'files'>) {
  const audio = Object.entries(files).filter(([, f]) => f.kind === 'audio');
  return (
    <div className="lf-stack" style={{ gap: 6 }}>
      <NativeSelect aria-label={t('Music')} value={musicOf(s) ?? ''} onChange={(e) => { const v = e.currentTarget.value || null; edit((x) => setMusic(x, v)); }}>
        <option value="">{t('No music')}</option>
        {audio.map(([id, f]) => <option key={id} value={id}>{f.name || t('Music')}</option>)}
      </NativeSelect>
      {!audio.length && <span className="lf-caption">{t('Add music you own or have permission to use in the Advanced editor.')}</span>}
    </div>
  );
}

function Backgrounds({ t, s, edit }: Pick<P, 't' | 's' | 'edit'>) {
  const now = backgroundOf(s);
  return (
    <div className="lf-mq-swatches" role="radiogroup" aria-label={t('Background')}>
      {QUICK_BACKGROUNDS.map((b) => (
        <button key={b} type="button" role="radio" aria-checked={now === b} aria-label={t(BG_NAME[b])} title={t(BG_NAME[b])} className="lf-mq-swatch" style={{ background: BACKGROUNDS[b].swatch }} onClick={() => edit((x) => setBackground(x, b))} />
      ))}
    </div>
  );
}

/** 모델의 앞 (영상 연출 3.1-3): 고르면 미리보기를 첫 3D 장면의 처음으로 — 시작 각도가 바로 보인다 */
const hasModelScene = (s: ProjectSnapshot) => s.scenes.some((sc) => sc.kind === 'model');
function Front({ t, s, edit, preview, compact }: Pick<P, 't' | 's' | 'edit' | 'preview'> & { compact?: boolean }) {
  const id = compact ? 'mq-front-sheet' : 'mq-front';
  return (
    <div className="lf-stack" style={{ gap: 6 }}>
      {compact ? <h3 id={id} className="lf-mq-h">{t('Which side is the front?')}</h3> : null}
      <FrontPicker snapshot={s} labelledBy={id} onPick={(side) => {
        edit((x) => setFrontSide(x, side));
        const first = sortedScenes(s.scenes).find((sc) => sc.kind === 'model'); if (first) preview.current?.seek(first.startFrame);
      }} />
      <span className="lf-caption">{t('The video opens on this side, seen at an angle.')}</span>
    </div>
  );
}

function Content({ t, d, files, q }: Pick<P, 't' | 'd' | 'files' | 'q'>) {
  const m = d.project.model;
  return <>
    {m && (
      <div className="lf-mq-content">
        <span className="lf-mq-content__icon" aria-hidden><BoxIcon size={18} /></span>
        <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{m.title}</b>
          <span className="lf-caption">{[m.version ? t('3D model v{n}', { n: m.version }) : t('3D model'), t('read-only copy')].join(' · ')}</span></span>
      </div>
    )}
    <QuickMedia projectId={d.project.id} files={files} q={q} />
  </>;
}

function Desktop(p: P) {
  const { t, q, s, leave, base, title, preview, view, setView } = p;
  const tpl = findTemplate(s.templateSlug ?? '');
  return <>
    <header className="lf-mq-top">
      <div className="lf-row" style={{ minWidth: 0 }}>
        <Link href={base} className="lf-mq-back" aria-label={t('Back to the project')} onClick={(e) => { e.preventDefault(); void leave(base); }}><ArrowLeft size={18} aria-hidden /></Link>
        <Link href="/studio/media" className="lf-mq-crumb" onClick={(e) => { e.preventDefault(); void leave('/studio/media'); }}>{t('Media Lab')}</Link><span className="lf-mq-crumb" aria-hidden>/</span>
        <h1 className="lf-mq-title lf-clamp1">{title}</h1>
        <IconButton size="sm" variant="ghost" aria-label={t('Rename')} icon={<Pencil size={14} />} onClick={p.rename} />
      </div>
      <div className="lf-row"><SaveState t={t} q={q} /><UndoRedo t={t} q={q} /></div>
      <div className="lf-row">
        <NativeSelect aria-label={t('Aspect ratio')} value={s.aspect} onChange={(e) => { const a = e.currentTarget.value as MediaAspect; p.edit((x) => setAspect(x, a)); }}>
          {ASPECTS.map((a) => <option key={a} value={a}>{a}</option>)}
        </NativeSelect>
        <nav className="lf-mq-modes" aria-label={t('Editor mode')}>
          <Link href={`${base}/quick`} aria-current="page">{t('Quick')}</Link>
          <Link href={`${base}/edit`} onClick={(e) => { e.preventDefault(); void leave(`${base}/edit`); }}>{t('Advanced')}</Link>
        </nav>
        <Button variant="primary" leadingIcon={<Upload size={16} />} onClick={() => void leave(`${base}/export`)}>{t('Export')}</Button>
      </div>
    </header>
    <div className="lf-mq-body">
      <aside className="lf-mq-side" aria-label={t('Look')}>
        <h2 className="lf-mq-h">{t('Template')}</h2>
        <TemplateCards {...p} />
        <p className="lf-caption">{t('Your edits stay when you change the template. You’ll be asked first.')}</p>
        <VisualBuild {...p} />
        {detailSlots(s).length > 0 && <><h2 className="lf-mq-h">{t('Detail spots')}</h2><Spots {...p} /></>}
        <h2 className="lf-mq-h">{t('What is it for?')}</h2>
        <div className="lf-mq-chips" role="group" aria-label={t('What is it for?')}>
          {MEDIA_TEMPLATES.filter((x) => !x.director).map((x) => <Chip key={x.slug} selected={!tpl?.director && tpl?.purpose === x.purpose} aria-pressed={!tpl?.director && tpl?.purpose === x.purpose} onClick={() => p.pick(x.slug)}>{t(PURPOSE_NAME[x.purpose])}</Chip>)}
          <Chip selected={!s.templateSlug} aria-pressed={!s.templateSlug} onClick={() => p.pick('blank')}>{t('Blank')}</Chip>
        </div>
        <h2 className="lf-mq-h" id="mq-style">{t.ctx('Style', 'video')}</h2>
        <StylePicker snapshot={s} suggested={p.suggested} onPick={p.pickStyle} labelledBy="mq-style" />
        <h2 className="lf-mq-h">{t('Aspect ratio')}</h2>
        <AspectPicker {...p} />
        <h2 className="lf-mq-h">{t('Length')}</h2>
        <LengthPicker {...p} />
      </aside>
      <main className="lf-mq-main">
        <div className="lf-mq-tools" role="toolbar" aria-label={t('Preview tools')}>
          <Button size="sm" variant={view.grid ? 'soft' : 'ghost'} aria-pressed={view.grid} leadingIcon={<Grid3x3 size={14} />} onClick={() => setView({ ...view, grid: !view.grid })}>{t('Grid')}</Button>
          <Button size="sm" variant={view.safeZone ? 'soft' : 'ghost'} aria-pressed={view.safeZone} leadingIcon={<Scan size={14} />} onClick={() => setView({ ...view, safeZone: !view.safeZone })}>{t('Safe zone')}</Button>
        </div>
        <QuickPreview ref={preview} snapshot={s} files={p.files} title={title} safeZone={view.safeZone} grid={view.grid} onModel={p.onModel} />
      </main>
      <aside className="lf-mq-side lf-mq-side--right" aria-label={t('Content')}>
        <h2 className="lf-mq-h">{t('Content')}</h2>
        <Content {...p} />
        {hasModelScene(s) && <><h2 className="lf-mq-h" id="mq-front">{t('Which side is the front?')}</h2><Front {...p} /></>}
        <h2 className="lf-mq-h">{t('Show in the video')}</h2>
        <TextFields {...p} />
        <h2 className="lf-mq-h">{t('Background')}</h2>
        <Backgrounds {...p} />
        <h2 className="lf-mq-h">{t('Music')}</h2>
        <MusicPicker {...p} />
        <h2 className="lf-mq-h">{t('Storyboard')}</h2>
        <Storyboard s={s} edit={p.edit} preview={preview} files={p.files} cover={p.d.project.cover} />
        <Link href={`${base}/edit`} className="ult-button lf-mq-advanced" data-variant="secondary" data-size="md" onClick={(e) => { e.preventDefault(); void leave(`${base}/edit`); }}>
          <span className="ult-button__icon" aria-hidden><SlidersHorizontal size={16} /></span><span className="ult-button__label">{t('Customize in Advanced editor')}</span>
        </Link>
      </aside>
    </div>
  </>;
}

type Sheet = 'format' | 'length' | 'scenes' | 'spots' | 'front' | 'style' | 'text' | 'music' | null;
function Phone(p: P) {
  const { t, q, s, leave, base, title, preview } = p;
  const [sheet, setSheet] = useState<Sheet>(null);
  const shown = shownBindings(s);
  const textLine = QUICK_BINDINGS.filter((b) => shown[b]).map((b) => t(BINDING_NAME[b])).join(', ') || t('None');
  const music = musicOf(s);
  const spots = detailSlots(s);
  const rows: [Exclude<Sheet, null>, string, string][] = [
    ['format', t('Aspect ratio'), s.aspect], ['length', t('Length'), t('{n} s', { n: lengthSeconds(s) })],
    ['scenes', t('Scenes'), sortedScenes(s.scenes).map((x) => t(x.name)).join(', ')],
    ...(spots.length ? [['spots', t('Detail spots'), spots.filter((x) => x.on).map((x) => x.chosen?.name ?? t('Detail {n}', { n: x.spot + 1 })).join(', ') || t('None')] as [Exclude<Sheet, null>, string, string]] : []),
    ...(hasModelScene(s) ? [['front', t('Front of the model'), frontSideName(t, s)] as [Exclude<Sheet, null>, string, string]] : []),
    ['style', t.ctx('Style', 'video'), t(findStyle(styleOf(s))?.name ?? 'None')],
    ['text', t('Text'), textLine], ['music', t('Music'), music ? p.files[music]?.name || t('On') : t('None')],
  ];
  const sheetBody: Record<Exclude<Sheet, null>, ReactNode> = {
    format: <AspectPicker {...p} />, length: <LengthPicker {...p} />, text: <TextFields {...p} compact />,
    scenes: <Storyboard s={s} edit={p.edit} preview={preview} files={p.files} cover={p.d.project.cover} compact />,
    front: <Front {...p} compact />, spots: <Spots {...p} />,
    style: <StylePicker snapshot={s} suggested={p.suggested} onPick={p.pickStyle} />,
    music: <><MusicPicker {...p} /><h3 className="lf-mq-h">{t('Background')}</h3><Backgrounds {...p} /></>,
  };
  return <>
    <header className="lf-mq-top">
      <Link href={base} className="lf-mq-back" aria-label={t('Back to the project')} onClick={(e) => { e.preventDefault(); void leave(base); }}><ArrowLeft size={20} aria-hidden /></Link>
      <h1 className="lf-mq-title lf-clamp1">{title}</h1>
      <IconButton aria-label={t('Undo')} variant="ghost" icon={<Undo2 size={20} />} disabled={!q.canUndo} onClick={q.undo} />
    </header>
    <div className="lf-mq-phone">
      <QuickPreview ref={preview} snapshot={s} files={p.files} title={title} safeZone={false} grid={false} compact onModel={p.onModel} />
      <SaveState t={t} q={q} />
      <h2 className="lf-mq-h">{t('Template')}</h2>
      <TemplateCards {...p} row />
      <VisualBuild {...p} />
      <ul className="lf-mq-rows">
        {rows.map(([k, label, value]) => (
          <li key={k}><button type="button" onClick={() => setSheet(k)} aria-haspopup="dialog">
            <span>{label}</span><span className="lf-mq-rows__value"><span className="lf-clamp1">{value}</span><ChevronRight size={16} aria-hidden /></span>
          </button></li>
        ))}
      </ul>
      <div className="lf-mq-more">
        <Info size={18} aria-hidden />
        <span className="lf-stack" style={{ gap: 4 }}><b>{t('Need more control?')}</b><span className="lf-caption">{t('The full timeline works best on a computer. Open this project there to use it.')}</span></span>
      </div>
      <div className="lf-mq-dock"><Button variant="secondary" fullWidth leadingIcon={<Upload size={16} />} onClick={() => void leave(`${base}/export`)}>{t('Export')}</Button></div>
    </div>
    {sheet && (
      <Dialog open onOpenChange={(o) => { if (!o) setSheet(null); }} title={rows.find((r) => r[0] === sheet)![1]} closeLabel={t('Close')} className="lf-mq-sheet"
        footer={<Button variant="primary" fullWidth onClick={() => setSheet(null)}>{t('Done')}</Button>}>
        {sheetBody[sheet]}
      </Dialog>
    )}
  </>;
}

function RenameDialog({ t, title, onClose, onSave }: { t: T; title: string; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const [v, setV] = useState(title); const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await onSave(v.trim()); } finally { setBusy(false); } };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Rename project')} closeLabel={t('Close')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" loading={busy} disabled={!v.trim()} onClick={() => void save()}>{t('Save')}</Button></>}>
      <Field label={t('Project name')}><Input value={v} maxLength={120} onChange={(e) => setV(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Enter' && v.trim()) void save(); }} /></Field>
    </Dialog>
  );
}
