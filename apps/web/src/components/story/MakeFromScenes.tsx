// 이 장면으로 만들기 (D06 · 시안 54 · 55): 저장한 3D 장면의 시점 · 제목 · 설명 · 순서로 영상 · 카드뉴스 · 사진의 새 작업을 만든다 (lib/story-reuse).
// 혼자 선다: 부르는 화면은 workId만 준다. 저장된 초안을 읽으므로 편집 중이면 beforeOpen에서 먼저 저장한다. STORY_3D_ENABLED인 화면에서만 둔다.
import { ArrowDown, ArrowRight, ArrowUp, Clapperboard, Image, Images, Info, Video } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Input, Spinner } from 'ultima-ds';
import { Button, Checkbox, Dialog, IconButton, Radio, SegmentedControl } from '@/ui';
import { makeFromScenes, storyReuseScenes } from '@/actions/story-reuse';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { PROJECTS_MAX } from '@api/lib/media-project-config';
import { REUSE_ASPECTS, REUSE_FORMATS, REUSE_SCENES_MAX, REUSE_TITLE_MAX, type ReuseFormat, type ReuseScene } from '@api/lib/story-reuse-config';
import type { MediaAspect } from '@api/lib/media-scene/schema';
import '@/styles/story-reuse.css';

const FORMATS: Record<ReuseFormat, { label: string; note: string; action: string; icon: ReactNode }> = {
  detail: { label: 'Detail video', note: 'Your saved views and highlighted parts', action: 'Make a detail video', icon: <Video size={20} aria-hidden /> },
  story: { label: 'Scene story video', note: 'Scene descriptions become captions', action: 'Make a story video', icon: <Clapperboard size={20} aria-hidden /> },
  cards: { label: 'Card news', note: 'One card for each scene', action: 'Make card news', icon: <Images size={20} aria-hidden /> },
  photo: { label: 'Photos', note: 'Keeps the scene captures as pictures', action: 'Make photos', icon: <Image size={20} aria-hidden /> },
};

/** 처음 고른 장면: 투어에 있는 것, 없으면 비공개가 아닌 것. 캡처가 있는 것만 한도까지 */
function firstPick(scenes: ReuseScene[]) {
  const usable = scenes.filter((s) => s.image && !s.hidden);
  const toured = usable.filter((s) => s.inTour);
  return new Set((toured.length ? toured : usable).slice(0, REUSE_SCENES_MAX).map((s) => s.pointId));
}

export function MakeFromScenes({ workId, open, onClose }: { workId: string; open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <ReuseDialog key={workId} workId={workId} onClose={onClose} />;
}

/** 여는 단추까지. Media Lab이 꺼져 있으면 아무것도 그리지 않는다 */
export function MakeFromScenesButton({ workId, beforeOpen, size = 'md', variant = 'secondary' }: {
  workId: string; /** 열기 전에 편집 중인 것을 저장한다. false면 열지 않는다 */ beforeOpen?: () => boolean | Promise<boolean>;
  size?: 'sm' | 'md' | 'lg'; variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const t = useT(); const { mediaV2 } = useRoot();
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  if (!mediaV2) return null;
  const start = async () => {
    setBusy(true);
    const ok = !beforeOpen || (await beforeOpen());
    setBusy(false); if (ok) setOpen(true);
  };
  return (
    <>
      <Button className="lf-reuse-open" variant={variant} size={size} leadingIcon={<Clapperboard size={16} aria-hidden />} disabled={busy} onClick={() => void start()} data-testid="story-reuse-open">{t('Make from these scenes')}</Button>
      <MakeFromScenes workId={workId} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ReuseDialog({ workId, onClose }: { workId: string; onClose: () => void }) {
  const t = useT(); const router = useRouter();
  const [scenes, setScenes] = useState<ReuseScene[] | null>(null);
  const [failed, setFailed] = useState('');
  const [format, setFormat] = useState<ReuseFormat>('detail');
  const [shape, setShape] = useState<Partial<Record<ReuseFormat, MediaAspect>>>({});
  const [on, setOn] = useState<ReadonlySet<string>>(new Set());
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const requests = useRef(new Map<string, string>());

  const load = useCallback(async () => {
    setFailed('');
    const r = await storyReuseScenes(workId).catch(() => null);
    if (r && 'ok' in r) { setScenes(r.scenes); setOn(firstPick(r.scenes)); return; }
    setFailed(r?.error ?? t('Something went wrong. Try again.'));
  }, [workId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const aspect = shape[format] ?? REUSE_ASPECTS[format][0]!;
  const picked = (scenes ?? []).filter((s) => on.has(s.pointId));
  const titleOf = (s: ReuseScene) => titles[s.pointId] ?? s.title;
  const long = picked.filter((s) => titleOf(s).trim().length > REUSE_TITLE_MAX);
  const full = picked.length >= REUSE_SCENES_MAX;
  const ready = picked.length > 0 && picked.length <= REUSE_SCENES_MAX && !long.length;
  const move = (i: number, by: 1 | -1) => setScenes((list) => {
    if (!list?.[i + by]) return list;
    const next = [...list]; [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    return next;
  });
  const toggle = (id: string, value: boolean) => setOn((v) => { const n = new Set(v); if (value) n.add(id); else n.delete(id); return n; });

  const make = async () => {
    setBusy(true); setError('');
    const pointIds = picked.map((s) => s.pointId);
    const named = Object.fromEntries(pointIds.flatMap((id) => (titles[id] === undefined ? [] : [[id, titles[id]]])));
    // 같은 내용으로 두 번 누르면 같은 요청 — 새 작업은 하나
    const same = JSON.stringify([format, aspect, pointIds, named]);
    const requestId = requests.current.get(same) ?? crypto.randomUUID(); requests.current.set(same, requestId);
    const r = await makeFromScenes(workId, { format, aspect, pointIds, titles: named, requestId }).catch(() => null);
    if (r && 'ok' in r) { onClose(); router.push(`/studio/media/projects/${r.id}/edit`); return; }
    setBusy(false); setError(r ? t(r.error, { n: PROJECTS_MAX }) : t('Something went wrong. Try again.'));
  };

  const none = !!scenes && !scenes.some((s) => s.image);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Make from these scenes')} closeLabel={t('Close')} className="lf-reuse"
      description={t('Each scene’s view, title and description come with it. You don’t type them again.')}
      footer={<>
        <Button className="lf-reuse__cancel" variant="ghost" size="md" onClick={onClose}>{t('Cancel')}</Button>
        <Button className="lf-reuse__go" variant="primary" size="md" leadingIcon={<ArrowRight size={16} aria-hidden />} disabled={busy || !ready} onClick={() => void make()} data-testid="story-reuse-go">{t(FORMATS[format].action)}</Button>
      </>}>
      {!scenes ? (
        failed ? <div className="lf-reuse__state" role="alert"><p>{failed}</p><Button variant="secondary" size="md" onClick={() => void load()}>{t('Try again')}</Button></div>
          : <div className="lf-reuse__state" role="status"><Spinner size="md" /><span className="lf-caption">{t('Loading your scenes…')}</span></div>
      ) : none ? (
        <div className="lf-reuse__state" data-testid="story-reuse-empty"><p>{t('No saved scenes with a picture yet.')}</p><p className="lf-caption">{t('Capture a scene in the tour order, save, then come back.')}</p></div>
      ) : (
        <div className="lf-reuse__body" data-testid="story-reuse">
          <fieldset className="lf-reuse__formats">
            <legend className="lf-reuse__label">{t('What do you want to make?')}</legend>
            {REUSE_FORMATS.map((f) => (
              <Radio key={f} name="story-reuse-format" className="lf-reuse__format" data-testid={`story-reuse-format-${f}`} checked={format === f} onChange={() => setFormat(f)}
                label={<span className="lf-reuse__formattext">{FORMATS[f].icon}<span><b>{t(FORMATS[f].label)}</b><span className="lf-caption">{t(FORMATS[f].note)}</span></span></span>} />
            ))}
          </fieldset>
          <div className="lf-reuse__side">
            <span className="lf-reuse__label" data-testid="story-reuse-count">{t('Scenes and order · {n} selected', { n: picked.length })}</span>
            <ol className="lf-reuse__scenes">
              {scenes.map((s, i) => {
                const chosen = on.has(s.pointId); const name = titleOf(s).trim() || t('Scene {n}', { n: i + 1 });
                const over = chosen && titleOf(s).trim().length > REUSE_TITLE_MAX;
                const note = !s.image ? t('No picture yet') : !chosen ? (s.hidden ? t('Private scene · left out') : t('Scene set aside')) : t('Number {n}', { n: picked.indexOf(s) + 1 });
                return (
                  <li key={s.pointId} className="lf-reuse__scene" data-off={!chosen || undefined} data-testid={`story-reuse-scene-${i}`}>
                    <div className="lf-reuse__row">
                      <Checkbox checked={chosen} disabled={!s.image || (!chosen && full)} onChange={(e) => toggle(s.pointId, e.currentTarget.checked)}
                        label={<span className="lf-reuse__scenetext">{s.image ? <img src={s.image} alt="" /> : <span className="lf-reuse__noimg" aria-hidden />}<span><b>{name}</b><span className="lf-caption">{note}</span></span></span>} />
                      <span className="lf-reuse__moves">
                        <IconButton variant="ghost" size="sm" icon={<ArrowUp size={16} />} aria-label={t('Move {name} up', { name })} disabled={i === 0} onClick={() => move(i, -1)} />
                        <IconButton variant="ghost" size="sm" icon={<ArrowDown size={16} />} aria-label={t('Move {name} down', { name })} disabled={i === scenes.length - 1} onClick={() => move(i, 1)} />
                      </span>
                    </div>
                    {chosen && (s.title.length > REUSE_TITLE_MAX) && (
                      <label className="lf-reuse__title">
                        <span className="lf-caption" data-over={over || undefined}>{t('Shorter title for this copy · {n}/{max}', { n: titleOf(s).trim().length, max: REUSE_TITLE_MAX })}</span>
                        <Input value={titleOf(s)} aria-invalid={over || undefined} data-testid={`story-reuse-title-${i}`} onChange={(e) => { const value = e.currentTarget.value; setTitles((v) => ({ ...v, [s.pointId]: value })); }} />
                      </label>
                    )}
                  </li>
                );
              })}
            </ol>
            {full && scenes.filter((s) => s.image).length > REUSE_SCENES_MAX && <p className="lf-caption" role="status">{t('Up to {n} scenes go into one project. Leave one out to add another.', { n: REUSE_SCENES_MAX })}</p>}
            <span className="lf-reuse__label">{t('Aspect ratio')}</span>
            <SegmentedControl<string> aria-label={t('Aspect ratio')} size="md" fullWidth value={aspect} options={REUSE_ASPECTS[format].map((a) => ({ value: a, label: a }))} onValueChange={(a) => setShape((v) => ({ ...v, [format]: a as MediaAspect }))} />
            <p className="lf-reuse__note"><Info size={18} aria-hidden /><span><b>{t('This makes a new copy')}</b><span className="lf-caption">{t('Changes there don’t touch the public tour or the work page.')}</span></span></p>
            {error && <p className="lf-reuse__error" role="alert">{error}</p>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
