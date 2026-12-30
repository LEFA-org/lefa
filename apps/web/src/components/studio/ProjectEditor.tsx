import { ArrowDown, ArrowRight, ArrowUp, Blocks, Box, Camera, Clapperboard, CloudUpload, Crop, Download, Globe, GripVertical, ImagePlus, Images, Import, Link2, MoreHorizontal, Play, Star, Trash2, X } from 'lucide-react';
import { MediaSuggest } from '@/components/studio/MediaSuggest';
import { useRouter } from '@/lib/navigation';
import { useActionState, useEffect, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { Alert, Button, Dialog, DropdownMenu, Field, IconButton, Input, MenuItem, MenuSeparator, Tag, useToast } from 'ultima-ds';
import AppLink from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { addProjectLink, addProjectPhotos, discardProjectChanges, removeProjectLink, publishProjectChanges, removeProjectPhoto, reorderProjectPhotos, setCover, uploadModel, type ActionState } from '@/actions/studio';
import type { MediaChanges } from '@api/lib/published-media';
import type { MediaRef } from '@api/lib/view';
import type { StudioPhoto } from '@api/lib/queries/studio';
import { useT } from '@/lib/i18n';
import { videoStill } from '@/lib/video-still';
import { bytes } from './Bits';
import { QuickEdit } from './QuickEdit';

type Result = ActionState | undefined | void;

function useAct() {
  const [pending, start] = useTransition(); const { toast } = useToast(); const router = useRouter(); const t = useT();
  const run = (fn: () => Promise<Result>, ok?: string) => start(async () => {
    const r = await fn();
    if (r?.error) toast({ title: t(r.error), tone: 'danger' }); else if (r?.message || ok) toast({ title: r?.message ? t(r.message) : ok!, tone: 'success' });
    router.refresh();
  });
  return [pending, run] as const;
}

/** 공개된 프로젝트에서 아직 공개 안 된 사진 · 표지 · 설명서 변경 — 공개하거나 버린다 (Litor에서 올린 것도 여기 모인다) */
export function UnpublishedChanges({ projectId, changes }: { projectId: string; changes: MediaChanges }) {
  const [pending, run] = useAct(); const [ask, setAsk] = useState(false); const t = useT();
  const added = changes.added.length; const removed = changes.removed.length;
  const tags: [string, 'success' | 'danger' | 'info'][] = [
    ...(added ? [[`+${t.plural(added, 'photo')}`, 'success'] as [string, 'success']] : []),
    ...(removed ? [[t('{photos} removed', { photos: t.plural(removed, 'photo') }), 'danger'] as [string, 'danger']] : []),
    ...(changes.cover ? [[t('New cover'), 'info'] as [string, 'info']] : []),
    ...(changes.instructions ? [[changes.instructions === 'new' ? t('New instructions PDF') : t('Instructions PDF removed'), 'info'] as [string, 'info']] : []),
    ...(changes.reordered ? [[t('New photo order'), 'info'] as [string, 'info']] : []),
  ];
  // 문장 맨 앞 항목은 대문자 키('The …'), 뒤따르는 항목은 소문자 키
  const lostItems: ((first: boolean) => string)[] = [
    ...(added ? [(f: boolean) => { const photos = t.plural(added, 'new photo'); return f ? t('The {photos}', { photos }) : t('the {photos}', { photos }); }] : []),
    ...(changes.cover ? [(f: boolean) => (f ? t('The new cover') : t('the new cover'))] : []),
    ...(changes.instructions === 'new' ? [(f: boolean) => (f ? t('The new instructions PDF') : t('the new instructions PDF'))] : []),
  ];
  const lost = lostItems.map((fn, i) => fn(i === 0)).join(', ');
  const lostCount = added + (changes.cover ? 1 : 0) + (changes.instructions === 'new' ? 1 : 0);
  const comeBack = removed === 1 ? t('The photo you removed comes back.') : t('The photos you removed come back.');
  const discardText = [
    lostCount && removed ? t(removed === 1 ? '{items} will be discarded. The photo you removed comes back.' : '{items} will be discarded. The photos you removed come back.', { items: lost })
      : lostCount ? t('{items} will be discarded.', { items: lost })
      : removed ? comeBack : '',
    t('Visitors keep seeing what they see now.'),
  ].filter(Boolean).join(' ');
  return (
    <section className="lf-panel lf-stack lf-se__pending" aria-label={t('Unpublished changes')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }}>
        <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 240 }}>
          <h2 className="lf-row lf-h2" style={{ fontSize: 16, gap: 8 }}><CloudUpload size={18} className="lf-se__pending-icon" />{t('Changes not published yet')}</h2>
          <p className="lf-caption">{t('Saved, but visitors still see the published version. Publish to show them, or discard to go back.')}</p>
        </div>
        <div className="lf-row">
          <Button variant="ghost" onClick={() => setAsk(true)} disabled={pending}>{t('Discard changes')}</Button>
          <Button variant="primary" loading={pending} onClick={() => run(() => publishProjectChanges(projectId))}>{t('Publish changes')}</Button>
        </div>
      </div>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{tags.map(([l, c]) => <Tag key={l} color={c} dot>{l}</Tag>)}</div>
      <Dialog open={ask} onOpenChange={setAsk} size="sm" title={t('Discard unpublished changes?')}
        description={discardText}
        footer={<><Button variant="ghost" onClick={() => setAsk(false)}>{t('Cancel')}</Button><Button variant="primary" loading={pending} onClick={() => { setAsk(false); run(() => discardProjectChanges(projectId)); }}>{t('Discard changes')}</Button></>} />
    </section>
  );
}

// 갤러리 동영상 (IMP-02): lib/media의 MAX_VIDEO_BYTES와 같은 한도 — 올리기 전에 알려 준다 (서버가 다시 본다)
const MAX_VIDEO_MB = 100;
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
// 자료 종류 (스펙 §4.3 "렌더를 실제 사진으로 표시하지 않음"): media.kind로 가른다 — render · snapshot은 3D 화면을 뜬 그림
type ItemKind = 'photo' | 'render' | 'video';
const kindOf = (m: MediaRef): ItemKind => (m.kind === 'video' ? 'video' : m.kind === 'render' || m.kind === 'snapshot' ? 'render' : 'photo');
const KIND_NAME: Record<ItemKind, string> = { photo: 'Photo {n}', render: '3D render {n}', video: 'Video {n}' };
const KIND_TAG: Record<ItemKind, string> = { photo: 'Photo', render: '3D render', video: 'Video' };
const KIND_ICON = { photo: Camera, render: Box, video: Play } as const;

/** 사진·3D 탭의 3D 모델 줄 (모델 버전이 하나라도 있을 때) — 보여 주는(고른) 버전과 상태, next = 그 뒤에 올리는 중이거나 멈춘 새 버전 */
export type ShowcaseModel = { number: number; status: 'uploaded' | 'converting' | 'ready' | 'failed'; current: boolean; next?: { number: number; failed: boolean } | null };

/**
 * 사진·3D 탭 (Studio IA v2 · FT-IA-A1 ~ AM3): 왼쪽 = 고른 자료의 큰 미리보기와 그 자료의 동작, 오른쪽 = 전시 자료 목록(사진 · 렌더 · 동영상 · 3D 모델).
 * 고르기(테두리)와 표지(별 배지)는 다르다 — 골라도 표지는 그대로이고, 표지는 Set as cover로만 바뀐다(누를 때 본 표지를 함께 보내 다른 탭이 바꿨으면 쓰지 않는다).
 * 순서: 끌어 놓기 · 고른 줄의 ↑ ↓ · 어느 줄에서나 Alt+↑/↓ · ⋯의 Move up / Move down(휴대폰은 끌지 않고). 표지를 빼면 다음 표지가 누구인지 먼저 묻는다.
 * 3D 모델을 고르면 modelStage(미리보기) · modelPanel(버전 · 올리기) · modelSide(방문자용 3D 표시)를 보인다 — 뒤 둘은 폼 칸이 있어 늘 그려 두고 숨긴다.
 * 고른 자료의 동작 줄(lf-sc__actions)은 다듬기(S5 · Touch up — 열면 이 화면 대신 QuickEdit, 닫으면 연 단추로 초점) · Media Lab에서 편집(S7)이 들어올 자리다.
 * onMediaLab: 사진의 "Edit in Media Lab" (Media Lab v2가 켜져 있을 때만 부르는 쪽이 준다). pick: 처음 고를 자료 (Media Lab에서 돌아왔을 때 — 없는 id면 무시)
 */
/** 사진·3D 탭의 구역 (D31): 사진 = 표지 · 갤러리 · 사진 동작 / 3D 모델 = 뷰어 · 촬영 · 방문자용 3D 표시 · 모델 파일. 한 구역 = 한 대상 */
export type ShowcaseSection = 'photos' | 'model';

export function CoverGallery({ projectId, media, coverId, changes = null, model = null, importHref, addModel, modelStage, modelPanel, modelSide, modelEditor = null, onMediaLab, onMake, pick = null, modelNote = null, afterPhotos = null, shelf = null, section, onSection }: {
  projectId: string; media: StudioPhoto[]; coverId: string | null; changes?: MediaChanges | null; model?: ShowcaseModel | null; importHref: string;
  onMediaLab?: (m: MediaRef, label: string) => void; pick?: string | null;
  /** 사진을 올린 직후의 "이 사진으로 만들기" — "새로 만들기"로 간다 */
  onMake?: (m: MediaRef) => void;
  /** 사진 구역 아래 3D 모델 안내 카드의 한 줄 (예: '모델에서 찍은 사진 3장 · …'). 없으면 모델 상태만 */
  modelNote?: string | null;
  /** Photo Mode: 3D 모델 구역의 '촬영한 사진' 선반 (꺼져 있으면 없다) */
  shelf?: ReactNode;
  /** 표지와 갤러리 목록 안, 줄 아래에 이어 붙는 것 (읽기 전용 모음) */
  afterPhotos?: ReactNode;
  /** 보고 있는 구역과 바꾸는 함수 (주소 ?section=) */
  section: ShowcaseSection; onSection: (s: ShowcaseSection) => void;
  /** 모델이 아직 없을 때의 Add 3D model (ModelUpload 하나 — 모델이 있으면 modelPanel 안에 있다) */
  addModel: ReactNode; modelStage: ReactNode; modelPanel: ReactNode; modelSide: ReactNode;
  /** 3D 장면 편집. 화면 안에 그리면(.lf-sced--inline) 뷰어 · 파일 · 표시 설정을 가리고 3D 모델 구역을 다 쓴다 */
  modelEditor?: ReactNode;
}) {
  const t = useT();
  const fresh = new Set(changes?.added ?? []); const gone = changes?.removed ?? [];
  const input = useRef<HTMLInputElement>(null);
  const [pending, run] = useAct();
  const { toast } = useToast(); const router = useRouter();
  // 순서 바꾸기 (04-05): 바로 보이고, 서버가 거절하면 다시 읽는 순서로 돌아간다
  const [order, setOrder] = useState(() => media.map((m) => m.id));
  useEffect(() => setOrder(media.map((m) => m.id)), [media]);
  const shown = order.map((id) => media.find((m) => m.id === id)).filter((m): m is StudioPhoto => !!m);
  const drag = useRef<number | null>(null);
  // 옮긴 뒤 초점은 옮긴 줄의 같은 자리로 (줄이 DOM에서 자리를 바꾸면 초점이 body로 빠진다) — 끝에 닿아 단추가 꺼지면 그 줄의 고르기 단추로. 몇 번째로 갔는지 읽어 준다
  const list = useRef<HTMLOListElement>(null);
  const refocus = useRef<{ id: string; on: 'pick' | 'up' | 'down' } | null>(null);
  const [said, setSaid] = useState('');
  const moveTo = (from: number, to: number, on: 'pick' | 'up' | 'down' | null = null) => {
    // 저장 중에는 받지 않는다 (요청이 엇갈려 순서가 섞이지 않게). 단추를 끄지 않는 것은 초점을 잃지 않으려고
    if (pending || to < 0 || to >= order.length || from === to) return;
    const next = [...order]; const [x] = next.splice(from, 1); next.splice(to, 0, x!);
    if (on) refocus.current = { id: x!, on };
    setSaid(t('Moved to {n}', { n: to + 1 }));
    setOrder(next); run(() => reorderProjectPhotos(projectId, next));
  };
  useLayoutEffect(() => {
    const r = refocus.current; if (!r) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-id="${r.id}"]`); if (!row) return;
    const want = r.on === 'pick' ? null : row.querySelector<HTMLButtonElement>(`[data-move="${r.on}"]`);
    (want && !want.disabled ? want : row.querySelector<HTMLElement>('.lf-sc__pick'))?.focus();
    refocus.current = null;
  });
  // 고른 자료: 고른 것이 사라지면(지움 · 다른 탭) 표지 → 첫 자료. 모델은 따로 고르지 않는다 — 3D 모델 구역이면 곧 모델 (D31)
  const [chosen, setChosen] = useState<string | null>(pick);
  useEffect(() => { if (pick) { setChosen(pick); onSection('photos'); } }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps
  // 다듬기를 적용한 뒤 새로 읽기 전에는 새 사진이 목록에 없다 — 그동안은 바뀌기 전 사진(같은 줄)을 고른 채로 (표지로 튀지 않게)
  const swapped = useRef<{ to: string; from: string } | null>(null);
  const want = chosen && swapped.current?.to === chosen && !shown.some((m) => m.id === chosen) ? swapped.current.from : chosen;
  const inModel = section === 'model';
  const selected = inModel ? 'model' : want && shown.some((m) => m.id === want) ? want : coverId && shown.some((m) => m.id === coverId) ? coverId : shown[0]?.id ?? null;
  const at = shown.findIndex((m) => m.id === selected); const item = !inModel && at >= 0 ? shown[at]! : null;
  // 3D 파일을 새로 올리면(이 화면에서 변환이 시작되면) 3D 모델 구역으로 가서 진행을 보여 준다 — 처음 열 때 이미 변환 중이던 것은 옮기지 않는다
  const converting = model && model.status !== 'ready' && model.status !== 'failed' ? `v${model.number}` : model?.next && !model.next.failed ? `v${model.next.number}` : null;
  const wasConverting = useRef(converting);
  useEffect(() => { if (converting && converting !== wasConverting.current) onSection('model'); wasConverting.current = converting; }, [converting]); // eslint-disable-line react-hooks/exhaustive-deps
  const mixed = new Set(shown.map(kindOf)).size > 1;
  const name = (m: MediaRef, n: number) => t(KIND_NAME[kindOf(m)], { n: n + 1 });

  // 사진을 올린 직후 "이 사진으로 만들기" (IA v3.1): 올리기 전에 있던 것을 적어 두고, 새로 읽은 목록에 더해진 첫 사진을 제안한다
  const beforeUpload = useRef<Set<string> | null>(null); const [suggest, setSuggest] = useState<string | null>(null);
  useEffect(() => {
    const had = beforeUpload.current; if (!had) return;
    const added = media.find((m) => !had.has(m.id) && kindOf(m) === 'photo');
    if (added) { beforeUpload.current = null; setSuggest(added.id); }
  }, [media]);
  const suggestAt = shown.findIndex((m) => m.id === suggest);

  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    beforeUpload.current = new Set(media.map((m) => m.id));
    const list = [...files];
    const photos = list.filter((x) => !x.type.startsWith('video/'));
    // 동영상은 하나씩 따로 보낸다 (요청 하나가 커지지 않게), 포스터 · 길이는 브라우저가 읽어 함께
    const videos = list.filter((x) => x.type.startsWith('video/'));
    const wrong = videos.find((x) => !VIDEO_TYPES.includes(x.type) || x.size > MAX_VIDEO_MB * 1024 * 1024);
    if (wrong) toast({ title: t('{name}: videos can be MP4, MOV or WebM, up to {mb} MB.', { name: wrong.name, mb: MAX_VIDEO_MB }), tone: 'danger' });
    const ok = videos.filter((x) => x !== wrong);
    if (input.current) input.current.value = '';
    if (!photos.length && !ok.length) return;
    run(async () => {
      try {
        let last: Result;
        if (photos.length) {
          const f = new FormData(); for (const x of photos) f.append('photos', x);
          last = await addProjectPhotos(projectId, f);
          if (last?.error) return last;
        }
        for (const v of ok) {
          const { poster, duration } = await videoStill(v);
          const f = new FormData(); f.append('photos', v);
          if (poster) f.append('poster:0', poster, 'poster.jpg');
          if (duration) f.set('duration:0', String(duration));
          last = await addProjectPhotos(projectId, f);
          if (last?.error) return last;
        }
        return last;
      } catch { return { error: t('Couldn’t upload. Check your connection and try again.') }; }
    });
  };
  const makeCover = (m: MediaRef) => run(async () => {
    const r = await setCover(projectId, m.id, coverId);
    if (r?.code === 'COVER_CHANGED') router.refresh(); // 새 표지를 보여 주고, 무엇이 바뀌었는지는 오류 알림이 말한다
    return r;
  });
  // 빼기: 표지가 아니면 바로, 표지면 다음 표지(동영상이 아닌 다음 자료 — 서버 firstStill과 같은 규칙)를 이름으로 알리고 묻는다.
  // 본 표지를 함께 보내 다른 탭이 표지를 바꿨으면 빼지 않는다(묻지 않고 표지를 빼거나, 다른 다음 표지를 알린 채로 빼지 않게). 뺀 뒤 초점은 옆 줄로
  const [asking, setAsking] = useState<MediaRef | null>(null);
  const removeNow = (m: MediaRef) => {
    const i = shown.findIndex((x) => x.id === m.id); const near = shown[i + 1] ?? shown[i - 1];
    if (near) refocus.current = { id: near.id, on: 'pick' };
    run(async () => {
      const r = await removeProjectPhoto(projectId, m.id, coverId);
      if (r?.code === 'COVER_CHANGED') router.refresh();
      return r?.ok ? { ok: true, message: kindOf(m) === 'video' ? 'Video removed' : 'Photo removed' } : r;
    });
  };
  const remove = (m: MediaRef) => (m.id === coverId ? setAsking(m) : removeNow(m));
  const next = asking ? shown.findIndex((m) => m.id !== asking.id && kindOf(m) !== 'video') : -1;
  const download = (m: MediaRef) => { const a = document.createElement('a'); a.href = m.url; a.download = ''; a.click(); };
  const addPhotos = <input ref={input} type="file" accept={`image/jpeg,image/png,image/webp,image/gif,${VIDEO_TYPES.join(',')}`} multiple hidden aria-label={t('Add photos or videos')} onChange={(e) => upload(e.target.files)} />;
  // 다듬기 (S5): 연 단추를 기억해 닫으면 그리로 초점을 돌린다. 적용하면 새 사진을 고르고, ⋯에서 열었으면 (줄이 새 사진으로 바뀌니) 그 줄로
  const [touching, setTouching] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const touchUp = (m: MediaRef) => {
    const a = document.activeElement as HTMLElement | null; // ⋯ 메뉴 항목에서 열었으면 그 줄의 ⋯ 단추 (메뉴는 닫히며 사라진다)
    opener.current = a?.closest('[role=menu]') ? list.current?.querySelector<HTMLElement>(`[data-id="${m.id}"] [aria-haspopup=menu]`) ?? null : a;
    before.current = chosen; setChosen(m.id); setTouching(m.id);
  };
  const touchedAt = shown.findIndex((m) => m.id === touching); const touched = touchedAt >= 0 ? shown[touchedAt]! : null;
  const before = useRef<string | null>(null); // 열기 전에 고른 것 — 취소하면 그대로 (⋯에서 다른 줄을 열었어도)
  const doneTouching = (applied?: string) => {
    const back = opener.current; setTouching(null);
    if (applied) { swapped.current = { to: applied, from: touching! }; setChosen(applied); } else setChosen(before.current);
    if (applied && back?.closest('.lf-sc__row')) refocus.current = { id: applied, on: 'pick' };
    else backTo.current = back;
  };
  // 패널이 사라지고 이 화면이 다시 보이는 같은 커밋에서 (안 그러면 초점이 body로 빠진다)
  const backTo = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { if (!touching && backTo.current) { backTo.current.focus(); backTo.current = null; } }, [touching]);

  // 빈 상태 (A1 · AM1): 사진 · 3D 모델이 둘 다 주 동작, 가져오기는 보조. 구역 전환 줄 · 도구 · 빈 목록은 숨긴다
  if (!shown.length && !gone.length && !model) return (
    <>
      <section className="lf-panel lf-sc__empty" aria-labelledby="sc-empty">
        <div className="lf-stack" style={{ gap: 6, alignItems: 'center', textAlign: 'center' }}>
          <h2 id="sc-empty" className="lf-h2">{t('Add what visitors will see')}</h2>
          <p className="lf-caption">{t('Photos of your build, a 3D model, or both. You can add the other one later.')}</p>
        </div>
        <div className="lf-sc__starts">
          <div className="lf-sc__start">
            <b className="lf-row" style={{ gap: 8 }}><Camera size={18} aria-hidden />{t('Photos')}</b>
            <span className="lf-caption">{t('JPG, PNG or WebP. One good photo is enough to publish.')}</span>
            <div><Button variant="primary" leadingIcon={<ImagePlus size={16} />} loading={pending} onClick={() => input.current?.click()} data-tutorial="add-photos">{t('Add photos')}</Button></div>
          </div>
          <div className="lf-sc__start">
            <b className="lf-row" style={{ gap: 8 }}><Box size={18} aria-hidden />{t('3D model')}</b>
            <span className="lf-caption">{t('BrickLink Studio (.io) or LDraw (.ldr, .mpd). We make the 3D view for you.')}</span>
            {addModel}
          </div>
        </div>
        <div className="lf-row" style={{ justifyContent: 'center' }}><AppLink href={importHref} className="lf-row lf-link" style={{ gap: 6 }}><Import size={16} aria-hidden />{t('Import from Instagram or files')}</AppLink></div>
        {addPhotos}
      </section>
      <div hidden className="lf-sc__side">{modelSide}</div>
    </>
  );

  // 사진 구역: 고른 사진의 동작. 자주 쓰는 셋만 보이고 나머지(원본 · 빼기)는 ⋯ (D31)
  const actions = item ? (
    <div className="lf-row lf-row--wrap lf-sc__actions" role="group" aria-label={t('Actions for {name}', { name: name(item, at) })}>
      {kindOf(item) !== 'video' && <Button variant="secondary" leadingIcon={<Crop size={16} />} data-touchup onClick={() => touchUp(item)}>{t('Touch up')}</Button>}
      {item.id !== coverId && kindOf(item) !== 'video' && <Button variant="secondary" leadingIcon={<Star size={16} />} loading={pending} onClick={() => makeCover(item)}>{t('Set as cover')}</Button>}
      {onMediaLab && kindOf(item) === 'photo' && <Button variant="ghost" leadingIcon={<Clapperboard size={16} />} onClick={() => onMediaLab(item, name(item, at))} data-testid="sc-media-lab">{t('Edit in Media Lab')}</Button>}
      <DropdownMenu aria-label={t('More actions for {name}', { name: name(item, at) })} width={220} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More actions for {name}', { name: name(item, at) })} data-testid="sc-more" />}>
        <MenuItem className="lf-sc__menuitem" icon={<Download size={16} />} onClick={() => download(item)}>{t('Download original')}</MenuItem>
        <MenuSeparator />
        <MenuItem className="lf-sc__menuitem" icon={<Trash2 size={16} />} danger disabled={pending} onClick={() => remove(item)}>{t('Remove from this work')}</MenuItem>
      </DropdownMenu>
    </div>
  ) : null;

  const list3d = model ? (
    <div className="lf-sc__bridge lf-row" style={{ gap: 12 }}>
      <span className="lf-thumb lf-sc__thumb lf-sc__thumb--model"><Box size={20} aria-hidden /></span>
      <span className="lf-sc__name lf-grow"><b className="lf-clamp1">{t('3D model · v{n}', { n: model.number })}</b>
        <span className="lf-caption">{modelNote && model.status === 'ready' ? modelNote : model.status === 'ready' ? t(model.current ? 'Ready · current version' : 'Ready') : model.status === 'failed' ? t('Upload stopped') : t('Converting')}</span></span>
      {(model.status === 'failed' || model.next?.failed) && <Tag color="danger" dot>{t('Failed')}</Tag>}
      <Button variant="ghost" trailingIcon={<ArrowRight size={16} />} onClick={() => onSection('model')} data-testid="sc-to-model">{t('To 3D model')}</Button>
    </div>
  ) : null;

  const photosView = (
    <>
      <div className="lf-panel lf-sc__viewer" data-empty={!item || undefined}>
      <div className="lf-sc__head">
        {item && <>
          <h2 className="lf-h2 lf-row lf-row--wrap" style={{ gap: 8 }}>{name(item, at)}{item.id === coverId && <Tag color="warning" dot={false} className="lf-sc__badge"><Star size={12} aria-hidden />{t('Cover')}</Tag>}{mixed && <KindTag k={kindOf(item)} />}</h2>
          <span className="lf-caption">{[t.ctx('{n} of {total}', 'item', { n: at + 1, total: shown.length }), item.width && item.height ? `${item.width} × ${item.height}` : null].filter(Boolean).join(' · ')}</span>
        </>}
      </div>
      <div className="lf-sc__stage">
        {item && (
          <figure className="lf-thumb lf-sc__view" data-kind={kindOf(item)}>
            {kindOf(item) === 'video' ? <video key={item.id} src={item.url} poster={item.poster ?? undefined} controls playsInline preload="metadata" aria-label={name(item, at)} />
              : <img src={item.url} alt={name(item, at)} />}
          </figure>
        )}
        {!item && (
          <div className="lf-panel lf-se__empty"><span className="lf-fw__icon" aria-hidden><Camera size={18} /></span>
            <b>{t('No photos yet')}</b>
            <span className="lf-caption">{model ? t('Add a photo, or take one of your 3D model. The first one becomes the cover.') : t('Add a photo. The first one becomes the cover.')}</span>
            <div className="lf-row lf-row--wrap" style={{ gap: 8, justifyContent: 'center' }}>
              <Button variant="primary" leadingIcon={<ImagePlus size={16} />} loading={pending} onClick={() => input.current?.click()} data-tutorial="add-photos">{t('Add photos')}</Button>
              {model && <Button variant="secondary" leadingIcon={<Box size={16} />} onClick={() => onSection('model')}>{t('To 3D model')}</Button>}
            </div>
          </div>
        )}
        {item && kindOf(item) === 'render' && <p className="lf-caption">{t('Pictures made from the 3D model are marked 3D render here and kept apart from photos on the public page.')}</p>}
        {item && shown.length === 1 && item.id === coverId && <p className="lf-caption">{t('Your first photo became the cover. You can change it any time.')}</p>}
      </div>
      {onMake && suggestAt >= 0 && !inModel && (
        <MediaSuggest key={suggest} title={t('Make something with the photo you just added?')} body={t('If you skip, your introduction and publish settings stay as they are.')} narrowBody={t('If you skip, your introduction stays as it is.')} onDismiss={() => setSuggest(null)} testid="media-suggest-upload">
          <Button variant="primary" trailingIcon={<ArrowRight size={16} />} onClick={() => onMake(shown[suggestAt]!)}>{t('Make something from this photo')}</Button>
        </MediaSuggest>
      )}
      {actions}
      </div>

      {/* 표지와 갤러리 목록 (A2 ~ A6 · AM2): 추가 단추 · 줄 · 순서 안내. 3D 모델 줄은 없다 — 아래 안내 카드가 3D 모델 구역으로 이어 준다 */}
      <section className="lf-panel lf-sc__list" aria-labelledby="sc-items">
        <div className="lf-sc__listhead">
          <div className="lf-stack" style={{ gap: 4 }}>
            <h2 id="sc-items" className="lf-h2">{t('Cover and gallery · {n}', { n: shown.length })}</h2>
            <p className="lf-caption">{t('Visitors see them in this order. The cover comes first in lists and links.')}</p>
          </div>
          <div className="lf-row lf-row--wrap lf-sc__add" style={{ gap: 8 }}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
            <Button size="sm" variant="secondary" leadingIcon={<ImagePlus size={16} />} loading={pending} onClick={() => input.current?.click()} data-tutorial="add-photos">{t('Add photos')}</Button>
            <LinkButton href={importHref} size="sm" variant="ghost" icon={<Import size={16} />}>{t('Import')}</LinkButton>
          </div>
        </div>
        {(fresh.size > 0 || gone.length > 0) && <span className="lf-caption">{[fresh.size && t('{n} new', { n: fresh.size }), gone.length && t('{n} removed', { n: gone.length })].filter(Boolean).join(', ')} — {t('not published')}</span>}
        <span className="lf-visually-hidden" role="status" aria-live="polite">{said}</span>
        <ol ref={list} className="lf-sc__rows" aria-label={t('Showcase items')} aria-busy={pending || undefined}>
          {shown.map((m, n) => {
            const k = kindOf(m); const on = m.id === selected; const label = name(m, n);
            return (
              <li key={m.id} data-id={m.id} className="lf-sc__row" data-selected={on || undefined} data-cover={m.id === coverId || undefined} data-new={fresh.has(m.id) || undefined} data-kind={k}
                draggable onDragStart={() => { drag.current = n; }} onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); if (drag.current !== null) moveTo(drag.current, n); drag.current = null; }}>
                <span className="lf-sc__grip" aria-hidden><GripVertical size={16} /></span>
                <span className="lf-sc__num" aria-hidden>{n + 1}</span>
                <button type="button" className="lf-sc__pick" aria-current={on || undefined} onClick={() => setChosen(m.id)}
                  onKeyDown={(e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveTo(n, n + (e.key === 'ArrowUp' ? -1 : 1), 'pick'); } }}>
                  <span className="lf-thumb lf-sc__thumb">{k === 'video' ? (m.poster ? <img src={m.poster} alt="" /> : <video src={`${m.url}#t=0.1`} muted playsInline preload="metadata" aria-hidden />) : <img src={m.url} alt="" />}
                    {k === 'video' && m.durationS ? <span className="lf-pill lf-se__vid" style={{ right: 4, bottom: 4 }}><Play size={10} aria-hidden />{clock(m.durationS)}</span> : null}</span>
                  <span className="lf-sc__name"><b className="lf-clamp1">{label}</b>{mixed && <KindTag k={k} />}</span>
                  {/* 표지 · 새 사진 표시는 단추 밖에 보이지만, 화면 읽기는 단추 이름에서 듣는다 */}
                  {m.id === coverId && <span className="lf-visually-hidden"> · {t('Cover')}</span>}
                  {fresh.has(m.id) && m.id !== coverId && <span className="lf-visually-hidden"> · {t('New')}</span>}
                </button>
                {m.id === coverId && <Tag color="warning" dot={false} className="lf-sc__badge" aria-hidden><Star size={12} aria-hidden />{t('Cover')}</Tag>}
                {fresh.has(m.id) && m.id !== coverId && <Tag color="success" aria-hidden>{t('New')}</Tag>}
                {on && shown.length > 1 && <span className="lf-row lf-sc__move">
                  <IconButton size="sm" variant="ghost" icon={<ArrowUp size={16} />} aria-label={t('Move up')} data-move="up" disabled={n === 0} onClick={() => moveTo(n, n - 1, 'up')} />
                  <IconButton size="sm" variant="ghost" icon={<ArrowDown size={16} />} aria-label={t('Move down')} data-move="down" disabled={n === shown.length - 1} onClick={() => moveTo(n, n + 1, 'down')} />
                </span>}
                <DropdownMenu aria-label={t('More for {name}', { name: label })} width={220} trigger={<IconButton size="sm" variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More for {name}', { name: label })} />}>
                  {n > 0 && <MenuItem className="lf-sc__menuitem" icon={<ArrowUp size={16} />} hint={t('to {n}', { n })} disabled={pending} onClick={() => moveTo(n, n - 1, 'pick')}>{t('Move up')}</MenuItem>}
                  {n < shown.length - 1 && <MenuItem className="lf-sc__menuitem" icon={<ArrowDown size={16} />} hint={t('to {n}', { n: n + 2 })} disabled={pending} onClick={() => moveTo(n, n + 1, 'pick')}>{t('Move down')}</MenuItem>}
                  {m.id !== coverId && k !== 'video' && <MenuItem className="lf-sc__menuitem" icon={<Star size={16} />} disabled={pending} onClick={() => makeCover(m)}>{t('Set as cover')}</MenuItem>}
                  {k !== 'video' && <MenuItem className="lf-sc__menuitem" icon={<Crop size={16} />} onClick={() => touchUp(m)}>{t('Touch up')}</MenuItem>}
                  {onMediaLab && k === 'photo' && <MenuItem className="lf-sc__menuitem" icon={<Clapperboard size={16} />} onClick={() => onMediaLab(m, label)}>{t('Edit in Media Lab')}</MenuItem>}
                  <MenuItem className="lf-sc__menuitem" icon={<Download size={16} />} onClick={() => download(m)}>{t('Download original')}</MenuItem>
                  <MenuSeparator />
                  <MenuItem className="lf-sc__menuitem" icon={<Trash2 size={16} />} danger disabled={pending} onClick={() => remove(m)}>{t('Remove from this work')}</MenuItem>
                </DropdownMenu>
              </li>
            );
          })}
          {gone.map((m) => (
            <li key={m.id} className="lf-sc__row" data-gone title={t('Removed — still shown to visitors until you publish changes')}>
              <span className="lf-sc__grip" /><span className="lf-sc__num" />
              <span className="lf-sc__pick"><span className="lf-thumb lf-sc__thumb"><img src={m.url} alt="" /></span><span className="lf-sc__name"><b>{t('Removed')}</b><span className="lf-caption">{t('not published')}</span></span></span>
            </li>
          ))}
        </ol>
        {shown.length > 1 && <p className="lf-caption"><span className="lf-hide-mobile">{t('Drag a row, or select it and use ↑ ↓ (Alt+↑ / Alt+↓ on a keyboard). The cover stays where it is.')}</span><span className="lf-sc__phone">{t('To reorder, tap ⋯ on a photo and use Move up or Move down.')}</span></p>}
        {shown.length === 1 && <p className="lf-caption">{t('One photo is enough to publish. Add more whenever you like.')}</p>}
        {list3d}
        {afterPhotos}
        <span className="lf-caption">{t('Photos: JPEG, PNG, WebP up to 20 MB. Videos: MP4, MOV or WebM up to {mb} MB.', { mb: MAX_VIDEO_MB })}</span>
      </section>
    </>
  );

  // 3D 모델 구역: 뷰어 · 촬영 · 촬영한 사진 선반 · 모델 파일 | 방문자용 3D 표시. 모델이 없으면 올리는 카드 하나
  const modelView = (
    <>
      <div className="lf-panel lf-sc__viewer">
      <div className="lf-sc__head">
        {model ? <h2 className="lf-h2 lf-row" style={{ gap: 8 }}>{t('3D model · v{n}', { n: model.number })}<KindTag k="model" /></h2> : <h2 className="lf-h2">{t('3D model')}</h2>}
      </div>
      <div className="lf-sc__stage">
        {model ? modelStage : (
          <div className="lf-panel lf-se__empty"><span className="lf-fw__icon" aria-hidden><Box size={18} /></span>
            <b>{t('No 3D model yet')}</b>
            <span className="lf-caption">{t('Add one so visitors can turn it around, and so you can take photos of it here.')}</span>
            {addModel}</div>
        )}
      </div>
      {model && shelf}
      </div>
      {model && <div className="lf-sc__file">{modelPanel}</div>}
    </>
  );

  return (<>
    <div className="lf-sc" data-section={section} hidden={!!touched}>
      {section === 'photos' ? photosView : modelView}
      {modelEditor && <div className="lf-sc__editor" hidden={section !== 'model'}>{modelEditor}</div>}
      {/* 방문자용 3D 표시는 폼 칸이 있어 늘 그려 두고 3D 모델 구역에서만 보인다 */}
      <div hidden={section !== 'model' || !model} className="lf-sc__side">{modelSide}</div>
      {addPhotos}
      {/* 표지 빼기 (스펙 §4.2): 다음 표지를 이름으로 먼저 알린다 */}
      <Dialog open={!!asking} onOpenChange={(o) => { if (!o) setAsking(null); }} size="sm" title={t('Remove the cover?')}
        description={next >= 0 ? t('{name} becomes the cover.', { name: name(shown[next]!, next) }) : t('This work won’t have a cover until you add a photo or make one from the 3D model.')}
        footer={<><Button variant="ghost" onClick={() => setAsking(null)}>{t('Cancel')}</Button><Button variant="danger" loading={pending} onClick={() => { const m = asking!; setAsking(null); removeNow(m); }}>{t('Remove')}</Button></>} />
    </div>
    {touched && <QuickEdit key={touched.id} projectId={projectId} photo={touched} name={name(touched, touchedAt)} index={touchedAt} total={shown.length} onClose={doneTouching} />}
  </>);
}

/** 자료 종류 표시: 실물 사진 · 3D 렌더 · 동영상 · 3D 모델 */
function KindTag({ k }: { k: ItemKind | 'model' }) {
  const t = useT(); const I = k === 'model' ? Box : KIND_ICON[k];
  return <Tag color={k === 'render' || k === 'model' ? 'info' : 'neutral'} dot={false} className="lf-sc__kind"><I size={12} aria-hidden />{t(k === 'model' ? '3D model' : KIND_TAG[k])}</Tag>;
}

/** 새 버전 올리기 — 점선 상자 (끌어다 놓기도). button(단추 색)이면 사진·3D 탭의 "Add 3D model" 단추 모양 (파일을 고르면 아래에 Upload) */
export function ModelUpload({ projectId, first, published, compact, button }: { projectId: string; first: boolean; /** 게시 중이면 새 버전이 바로 보이지 않게 "현재 버전으로"를 끈 채 둔다 */ published?: boolean; compact?: boolean; button?: 'primary' | 'secondary' }) {
  const [state, action, pending] = useActionState((s: ActionState, f: FormData) => uploadModel(projectId, s, f), undefined);
  const [name, setName] = useState(''); const t = useT();
  const { toast } = useToast(); const router = useRouter(); const form = useRef<HTMLFormElement>(null); const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state?.ok) { toast({ title: state.message ?? t.ctx('Uploaded', 'toast'), tone: 'success' }); form.current?.reset(); setName(''); router.refresh(); } }, [state, toast, router]);
  return (
    <form ref={form} action={action} className="lf-stack" style={{ gap: 12 }} id="upload">
      {state?.error && <Alert tone="danger" title={state.error} />}
      <label className={button ? 'ult-button lf-sc__modelbtn' : 'lf-model-drop'} data-variant={button} data-compact={compact || undefined}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f && file.current) { const dt = new DataTransfer(); dt.items.add(f); file.current.files = dt.files; setName(f.name); } }}>
        {button ? <><Box size={16} aria-hidden className="ult-button__icon" /><span className="ult-button__label lf-clamp1">{name || t('Add 3D model')}</span></> : <>
          <span className="lf-iconbox"><CloudUpload size={18} /></span>
          <span style={{ fontWeight: 500 }}>{name || (first ? t('Upload your model') : t('Upload a new version'))}</span>
          <span className="lf-caption">{t('Studio (.io) or LDraw (.ldr, .mpd) · up to 64 MB · old versions are kept')}</span>
        </>}
        <input ref={file} type="file" name="model" accept=".io,.ldr,.mpd,.litor" required className="lf-visually-hidden" onChange={(e) => setName(e.target.files?.[0]?.name ?? '')} />
      </label>
      {name && <>
        {!first && <Field label={t('What changed?')} optional><Input name="label" placeholder={t('Longer legs, new cockpit')} maxLength={120} /></Field>}
        <div className="lf-row lf-row--between lf-row--wrap">
          {!first ? <label className="lf-check"><input key={String(published)} type="checkbox" name="makeCurrent" value="on" defaultChecked={!published} /> {t('Make it the current version when ready')}</label> : <span />}
          <Button type="submit" variant="primary" loading={pending}>{t('Upload')}</Button>
        </div>
      </>}
    </form>
  );
}

// 링크와 영상 (06-22, Figma S02 · Links and videos): 링크만 남긴다 — 유튜브 · 비메오는 프로젝트 페이지에서 공식 플레이어로
type Link = { id: string; provider: 'instagram' | 'files' | 'flickr' | 'rebrickable' | 'url'; url: string | null; label: string; title: string; embed: { kind: 'youtube' | 'vimeo'; id: string } | null; sharedAt: string | null };
const SITE: Record<Link['provider'], [string, typeof Camera]> = { instagram: ['Instagram', Camera], flickr: ['Flickr', Images], rebrickable: ['Rebrickable', Blocks], url: ['', Globe], files: ['Your files', Globe] };
export function LinksField({ projectId, links }: { projectId: string; links: Link[] }) {
  const [pending, run] = useAct(); const [raw, setRaw] = useState(''); const [error, setError] = useState<string | null>(null);
  const [adding, startAdd] = useTransition(); const router = useRouter(); const { toast } = useToast(); const t = useT();
  const add = () => startAdd(async () => {
    if (!raw.trim()) return;
    const r = await addProjectLink(projectId, raw);
    if (r?.error) { setError(r.error); return; }
    setError(null); setRaw(''); toast({ title: r?.message ?? t('Link added'), tone: 'success' }); router.refresh();
  });
  return (
    <section className="lf-panel lf-stack lf-se__card" aria-label={t('Links and videos')}>
      <div><h2 className="lf-h2">{t('Links and videos')}</h2><p className="lf-caption">{t('Link to this build on other sites. Nothing is copied — videos play from YouTube or Vimeo.')}</p></div>
      <form className="lf-row lf-se__linkadd" style={{ gap: 8, alignItems: 'flex-start' }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="lf-grow" style={{ minWidth: 0 }}>
          <Field label={t('Link')} error={error ?? undefined}><Input type="url" inputMode="url" value={raw} onChange={(e) => { setRaw(e.currentTarget.value); if (error) setError(null); }} placeholder={t('Paste a link — YouTube, Vimeo, Instagram, Flickr, Rebrickable or any page')} leadingIcon={<Link2 size={16} />} /></Field>
        </div>
        <Button type="submit" variant="secondary" loading={adding} disabled={!raw.trim()} style={{ marginTop: 22 }}>{t('Add link')}</Button>
      </form>
      {links.length > 0 && (
        <ul className="lf-stack lf-se__links" style={{ gap: 8 }}>
          {links.map((l) => {
            const [rawSite, Icon] = l.embed ? [l.embed.kind === 'youtube' ? 'YouTube' : 'Vimeo', Play] as const : SITE[l.provider];
            const site = rawSite && t(rawSite);
            const host = l.url ? l.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : '';
            const name = l.title || (l.sharedAt || l.label ? t('Imported from {site}', { site }) : host);
            return (
              <li key={l.id} className="lf-row lf-se__link">
                <span className="lf-se__linkicon" aria-hidden><Icon size={16} /></span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <b className="lf-clamp1">{name}</b>
                  <span className="lf-caption lf-clamp1">{[site || host.split('/')[0], l.label, l.embed ? t('plays on the work page') : t('link only')].filter(Boolean).join(' · ')}</span>
                </span>
                {l.embed && <Tag color="info">{t('Video')}</Tag>}
                <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Remove {name}', { name })} disabled={pending} onClick={() => run(() => removeProjectLink(projectId, l.id))} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('Only YouTube and Vimeo play here. For photos from other sites, save them and add them to the gallery.')}</p>
    </section>
  );
}
