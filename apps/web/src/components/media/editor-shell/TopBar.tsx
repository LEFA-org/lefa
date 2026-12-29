// 편집기 위 막대 하나 (D5 ED01 · ED05, 56px): 돌아가기 · Media Lab / 이름 + 연필(이름 바꾸기) · 가운데 Template | Fine-tune · 프로젝트 상태 · 저장 상태 · 되돌리기 · 다시 하기 · Export(+ 메뉴).
// 두 모드에서 같은 자리, 같은 것. 휴대폰(EDM01, 영상 · 이미지가 같다): 돌아가기 · 이름(아래 저장 상태) · Export — 모드 바꾸기는 그 아래 줄,
// 되돌리기 · 다시 하기는 미리보기 왼쪽 위(EditorShell), 둘러보기 다시 보기는 더 보기(사진 · 옛 화면은 Format) 시트
import { ArrowLeft, ChevronLeft, CircleHelp, CloudAlert, CloudCheck, CloudOff, CloudUpload, LayoutTemplate, MapPin, Pencil, Redo2, SlidersHorizontal, Undo2, Upload } from 'lucide-react';
import { useState, type MouseEvent as RMouseEvent, type ReactNode, useSyncExternalStore } from 'react';
import { Button, IconButton, SegmentedControl, Tooltip, useToast } from 'ultima-ds';
import { FeedbackButton } from '@/components/feedback/Feedback';
import Link from '@/components/Link';
import { ExportMenu } from '@/components/media/editor/ProjectBar';
import { clock } from '@/components/media/editor/time';
import type { SaveState } from '@/components/media/editor/useEditor';
import { projectStatusTag } from '@/components/media/ProjectStatus';
import type { T } from '@/lib/i18n';
import { workReturnHref } from '@api/lib/media-entry-config';
import { STILL_FRAME } from '@api/lib/media-scene';
import { PROJECTS_MAX } from '@api/lib/media-project-config';
import { imageSizeLine } from './image-parts';
import { mediaTourLength } from './MediaTour';
import type { EditorMode, Shell } from './useShell';
import '@/styles/media-apply.css';

const SAVE: Record<SaveState, { label: string; icon: ReactNode; tone?: 'danger' | 'warning' }> = {
  saved: { label: 'Saved', icon: <CloudCheck size={16} /> },
  unsaved: { label: 'Unsaved changes', icon: <CloudCheck size={16} /> },
  saving: { label: 'Saving…', icon: <CloudUpload size={16} /> },
  offline: { label: 'Offline', icon: <CloudOff size={16} />, tone: 'warning' },
  failed: { label: 'Couldn’t save', icon: <CloudOff size={16} />, tone: 'danger' },
  conflict: { label: 'Changed in another tab', icon: <CloudAlert size={16} />, tone: 'warning' },
};
/** 마지막 저장 시각 — 오늘이 아니면 날짜까지 (t.date에 시각 옵션만 주면 날짜가 붙어서 오늘은 toLocaleTimeString) */
export const saveTime = (t: T, at: string) => (new Date(at).toDateString() === new Date().toDateString()
  ? new Date(at).toLocaleTimeString(t.locale, { hour: 'numeric', minute: '2-digit' })
  : t.date(at, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
/** 저장 상태 한 줄. short(휴대폰 이름 아래)면 저장됨에만 시각을 붙인다 */
export function saveLine(t: T, state: SaveState, savedAt: string | null, short = false): string {
  const time = savedAt ? saveTime(t, savedAt) : null;
  if (time && state === 'saved') return t('Saved · {time}', { time });
  if (time && !short && state === 'failed') return t('Couldn’t save · Last saved {time}', { time });
  if (time && !short && state === 'offline') return t('Offline · Last saved {time}', { time });
  return state === 'saving' ? t.ctx('Saving…', 'editor') : t(SAVE[state].label);
}
const subscribeNever = () => () => {};
/** 저장 상태 (두 모드 같은 자리) — 예전 두 화면의 이름표(save-state · lf-mq-save)를 함께 단다 */
export function SaveBadge({ state, savedAt, t, short }: { state: SaveState; savedAt: string | null; t: T; short?: boolean }) {
  const v = SAVE[state];
  // 서버(UTC)와 브라우저의 시각 표기가 달라 하이드레이션이 어긋나지 않게, 시각은 브라우저에서만 붙인다
  const hydrated = useSyncExternalStore(subscribeNever, () => true, () => false);
  return <span className="lf-mle-save lf-mq-save" role="status" data-tone={v.tone} data-state={state} data-testid="save-state"><span aria-hidden>{v.icon}</span>{saveLine(t, state, hydrated ? savedAt : null, short)}</span>;
}
/** 저장 상태에서 바로 하는 일 (시안 11 ①): 실패면 "다시 저장", 다른 탭과 어긋났으면 "사본으로 저장" */
export function SaveAction({ sh }: { sh: Shell }) {
  const { ed, t } = sh; const { toast } = useToast(); const [busy, setBusy] = useState(false);
  if (ed.state === 'failed' || ed.state === 'offline') return <Button size="sm" variant="secondary" onClick={ed.retryNow} data-testid="save-retry">{t('Save again')}</Button>;
  if (ed.state !== 'conflict') return null;
  const copy = async () => {
    setBusy(true);
    try { const r = await ed.keepCopy(); if (r !== true) toast({ title: r ? t(r, { n: PROJECTS_MAX }) : t('Couldn’t make the copy. Try again.'), tone: 'danger' }); }
    finally { setBusy(false); }
  };
  return <Button size="sm" variant="secondary" loading={busy} onClick={() => void copy()} data-testid="save-copy">{t('Save as a copy')}</Button>;
}

/** Template | Fine-tune (라디오 묶음 하나 — Tab 한 번, ←/→로 바꾼다) */
export function ModeSwitch({ sh, fullWidth }: { sh: Shell; fullWidth?: boolean }) {
  const { t, mode, setMode } = sh;
  return (
    <SegmentedControl<EditorMode> aria-label={t('Editor mode')} size="md" value={mode} onValueChange={setMode} className="lf-ed5-mode" {...(fullWidth ? { fullWidth } : {})}
      options={[{ value: 'template', label: t('Template'), icon: <LayoutTemplate size={16} aria-hidden /> }, { value: 'fine', label: t('Fine-tune'), icon: <SlidersHorizontal size={16} aria-hidden /> }]} />
  );
}

export function TopBar({ sh, onTour, onPoints }: { sh: Shell; onTour: () => void; /** 관람 포인트 편집기를 연다 */ onPoints: () => void }) {
  const { t, p, d, ed, play, s, title, setRenaming, phone, exportHref, openExport, sameScreen } = sh;
  const overview = `/studio/media/projects/${p.id}`;
  // 작품에서 들어온 작업 (Studio IA v2 S7 · FT-IA-C3): ← 작품 이름 — 고친 것을 저장한 뒤 그 작품의 들어온 탭으로 (돌아가기만으로는 갤러리가 바뀌지 않는다). 아니면 지금처럼 개요로
  const work = p.work && p.entry ? { title: p.work.title, href: workReturnHref(p.work.id, p.entry.origin, p.id) } : null;
  const back = work?.href ?? overview;
  const backLabel = work ? t('Back to {work}', { work: work.title }) : t('Back to the project');
  const image = sh.image;
  // 이미지: 내보내기는 스틸 한 장 (STILL_FRAME) — 미리보기와 같은 프레임. PNG · JPG는 내보내기 화면에서 고른다
  const href = image ? exportHref({ kind: 'image', frame: String(STILL_FRAME) }) : exportHref();
  const goExport = (e: RMouseEvent) => { if (!ed.dirty && !sameScreen(href) && !sh.exportBlocked()) return; e.preventDefault(); void openExport(href); };
  const exportLink = (
    <Link href={href} onClick={goExport} className="ult-button" data-variant="primary" data-size="md" data-export-trigger="">
      <span className="ult-button__icon" aria-hidden><Upload size={16} /></span><span className="ult-button__label">{image ? t('Export image') : t.ctx('Export', 'media')}</span>
    </Link>
  );
  const undo = <Tooltip content={t('Undo')}><IconButton size="md" variant="ghost" aria-label={t('Undo')} aria-keyshortcuts="Control+Z Meta+Z" icon={<Undo2 size={16} />} onClick={ed.undo} disabled={!ed.canUndo} /></Tooltip>;
  const redo = <Tooltip content={t('Redo')}><IconButton size="md" variant="ghost" aria-label={t('Redo')} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" icon={<Redo2 size={16} />} onClick={ed.redo} disabled={!ed.canRedo} /></Tooltip>;

  const points = (size: 'md' | 'lg') => <Tooltip content={t('Viewing points')}><IconButton size={size} variant="ghost" aria-label={t('Viewing points')} icon={<MapPin size={18} />} onClick={onPoints} data-testid="viewpoints-open" /></Tooltip>;

  // ? (EDT13): 둘러보기를 다시 본다 — 언제나 있고 일을 막지 않는다
  const tour = <Tooltip content={t('Replay the tour · {n} steps', { n: mediaTourLength(phone) })}><IconButton size="md" variant="ghost" aria-label={t('Replay the tour')} icon={<CircleHelp size={16} />} onClick={onTour} aria-haspopup="dialog" data-testid="tour-replay" /></Tooltip>;

  if (phone) return (
    <header className="lf-ed5-top lf-mle-top" data-phone="">
      <Link href={back} className="lf-mle-back" aria-label={backLabel} data-testid="editor-back"><ChevronLeft size={22} aria-hidden /></Link>
      <div className="lf-ed5-top__name">
        <h1 className="lf-mle-top__title lf-clamp1">{title}</h1>
        {/* 카메라 시점 편집 중에는 그 화면의 막대가 저장 상태를 가진다 */}
        {!sh.camEdit && <SaveBadge state={ed.state} savedAt={ed.savedAt} t={t} short />}
      </div>
      <FeedbackButton />
      {points('lg')}
      {exportLink}
    </header>
  );
  return (
    <header className="lf-ed5-top lf-mle-top">
      <div className="lf-ed5-top__start">
        {work
          ? <Link href={back} className="lf-mle-back lf-mle-back--work" aria-label={backLabel} data-testid="editor-back"><ArrowLeft size={18} aria-hidden /><span>{work.title}</span></Link>
          : <Link href={overview} className="lf-mle-back" aria-label={backLabel} data-testid="editor-back"><ArrowLeft size={18} aria-hidden /></Link>}
        <nav aria-label={t('Breadcrumb')} className="lf-mle-crumbs"><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>/</span></nav>
        <h1 className="lf-mle-top__title lf-clamp1">{title}</h1>
        <Tooltip content={t('Rename')}><IconButton size="md" variant="ghost" aria-label={t('Rename')} icon={<Pencil size={16} />} onClick={() => setRenaming(true)} /></Tooltip>
      </div>
      <div className="lf-ed5-top__mid">{image ? <span className="lf-mimg-chip" data-testid="image-size-chip">{imageSizeLine(t, s.aspect)}</span> : <ModeSwitch sh={sh} />}</div>
      <div className="lf-ed5-top__end">
        <span className="lf-mw1d-state" data-testid="project-state">{projectStatusTag(t, d.state)}</span>
        <span className="lf-mle-savebox"><SaveBadge state={ed.state} savedAt={ed.savedAt} t={t} /><SaveAction sh={sh} /></span>
        <FeedbackButton />{points('md')}{!image && tour}{undo}{redo}
        <span className="lf-mle-scn-export">
          {exportLink}
          {!image && <ExportMenu onVideo={() => void openExport(href)} onFrame={() => void openExport(exportHref({ kind: 'image', frame: String(play.frame) }))}
            frameLabel={t('{time}, frame {n}', { time: clock(play.frame, s.fps), n: play.frame })} />}
        </span>
      </div>
    </header>
  );
}
