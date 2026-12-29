// Media Lab v2 · 새 프로젝트 3단계 (이미지 모드 FT-MI-A1 Type · D4 MLS02a Source · MLS02c Setup). 첫 단계에서 이미지 · 영상을 고른다 — 종류를 이미 아는 진입(?kind=, 작품의 표지 · 갤러리 · 홍보 목적, ?log=1, ?template=)은 Type을 건너뛴다.
// 이미지는 길이 칸이 없고 사진은 한 장, Build Log · 템플릿 · 음악이 없다 (만든 뒤 종류는 바꾸지 않는다).
// 앞 설명: 새 프로젝트 2단계 (D4 MLS02a Source · MLS02c Setup). Back을 눌러도 고른 것 · 적은 것은 남는다. 템플릿은 묻지 않는다 — 기본 Cinematic Reveal (?template=이 있으면 그것), 바꾸는 곳은 편집기 갤러리.
// Source: 내 작품(주인 것만 — 서버가 다시 확인) · 모델 파일(.io · .ldr · .mpd, 64 MB까지 — 이름 · 크기 · 파일 머리를 고를 때 보고 서버가 다시 본다. 숨은 비공개 작품의 첫 버전이 된다)
//   · 사진과 동영상(기존 업로드 확인을 그대로, 음원도 함께 고를 수 있다 — 첫 음원이 영상에 깔린다) · 샘플(샘플 작품이 있을 때만).
// 만들면 모델이 있는 출발점(작품의 모델 · 모델 파일 · 샘플)은 파일 확인(/check?auto=1)으로 간다 — 그려지지 않는 부품 · 큰 모델 같은 경고는 거기서만 보이고, 알릴 것이 없으면 저절로 편집기로 넘어간다.
// 사진 · 동영상만이면 바로 편집기(/studio/media/projects/:id/edit).
// 원본 작품 · 파일은 바꾸지 않는다 — 프로젝트는 복사본을 가리킨다
// 작품에서 목적을 갖고 들어오면 (Studio IA v2 S6 — entry, 로더가 내 작품인지 · 고른 사진이 그 작품 갤러리에 있는지 본 것): Source를 채운 채 Setup부터 열고, 목적에 맞는 비율 · 템플릿을 골라 둔다.
//   만들기는 그래도 "Create project" 단추에서만. 고른 사진만 담고 들어온 길(intent · origin)을 프로젝트에 남긴다. Change · Back으로 Source에 돌아가 다른 작품을 고르면 보통 흐름이다
import { ArrowRight, Box, Check, ChevronLeft, CircleHelp, Folder, Images, Info, Play, Plus, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Field, IconButton, Input, Tooltip, useToast } from 'ultima-ds';
import { createMediaProject, listBuildLogPhotos } from '@/actions/media-projects';
import { PhotoChooser } from '@/components/media/PhotoChooser';
import { ShootTip } from '@/components/media/shoot/ShootEntries';
import '@/styles/media-physical-p1-entry.css';
import '@/styles/media-entry.css';
import '@/styles/media-image.css';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useT, type T } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { AUDIO_ACCEPT, AUDIO_MAX_MB, AUDIO_NOTE, AUDIO_PER_PROJECT, MODEL_EXTENSIONS, UPLOAD_ACCEPT, PHOTOS_MAX, PROJECTS_MAX, PHOTO_TEMPLATES, isAudioFile, PROJECT_ASPECTS, IMAGE_ASPECT, TITLE_MAX, currentTemplate, isProjectKind, isTemplateSlug, newProjectLanding, modelContentError, modelFileError, modelTitle, uploadKindOf, type MediaProjectAspect, type MediaProjectKind } from '@api/lib/media-project-config';
import { outputSize } from '@api/lib/media-layout';
import { HEVC_NOTICE, groupRefusals, phoneFormatRefusal } from '@api/lib/media-physical-config';
import type { WizardWork } from '@api/lib/media-projects';
import type { BuildLogPhoto } from '@api/lib/media-buildlog';
import { PHYSICAL_CONFIG } from '@api/lib/media-physical-p1-config';
import { ENTRY_PRESETS, entryKind, entryTemplate, type EntryIntent, type EntryOrigin } from '@api/lib/media-entry-config';
import { startTemplateFor } from '@api/lib/media-scene/photo-templates';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import { BrandPick } from '@/components/media/BrandPresets';
import { WizardTour } from '@/components/media/WizardTour';
import { KindStep } from '@/components/media/KindStep';
import { TURN_TEMPLATE, formatCatalog, recommend, type Example, type FixAction, type FormatItem, type Material } from '@api/lib/media-recommend';
import { HowStep, howWorkLine, type How, type HowSubject } from '@/components/media/HowStep';
import { adoptSample } from '@/actions/photo-results';
import { useRoot } from '@/lib/root';
import { shootUrl } from '@/lib/photo-ml';
import { sendAssetsSelected } from '@/lib/events';
import type { BrandPreset } from '@api/lib/media-brands';
import { DEVICE_720P_NOTE, isMobile, type CapabilityEnv } from '@api/lib/media-export/capability';
import { uploadForm, type Picked } from '@/lib/media/upload';

/** 고른 작품의 Build Log 사진 (실물 창작자 P1 · D16 A): 읽는 중 · 못 읽음 · 읽음 */
type BuildLog = { state: 'idle' | 'loading' | 'error' } | { state: 'ready'; photos: BuildLogPhoto[]; posts: number; workPhotos: number };
type Sample = { id: string; title: string; cover: string | null; parts: number | null };
type Source = 'work' | 'upload' | 'photos' | 'sample';
/** 작품에서 들어온 길 (로더가 확인한 것): 목적 · 돌아갈 곳 · 그 작품 갤러리에서 고른 사진 (없으면 작품 사진 전부) */
export type WizardEntry = { workId: string; intent: EntryIntent; origin: EntryOrigin; back: string; photos: { id: string; kind: 'image' | 'video'; url: string | null }[] };

const VIS: Record<string, string> = { public: 'Public', unlisted: 'Link-only', private: 'Private' };
/** "3D model v4 · 3 photos · Public" */
const workLine = (t: T, w: WizardWork) => [
  w.model === 'ready' ? t('3D model v{n}', { n: w.version ?? 1 }) : w.model === 'converting' ? t('3D model being prepared') : w.model === 'failed' ? t('3D model couldn’t be read') : null,
  w.photos ? t.plural(w.photos, 'photo') : null,
  w.status === 'published' ? t(VIS[w.visibility] ?? w.visibility) : w.status === 'draft' ? t('Private draft') : t('Private'),
].filter(Boolean).join(' · ');
const ASPECT_USE: Record<MediaProjectAspect, string> = { '9:16': 'Reels, Shorts, TikTok', '4:5': 'Tall feed posts', '1:1': 'Instagram feed', '16:9': 'YouTube, websites' };
/** Type 카드의 예시 그림: 고른 작품이 없을 때만. 다른 사람 작품 표지를 빌리지 않는다. Wikimedia Commons "Lego 2014.JPG" (Lesekreis, CC0) */
const EXAMPLE_COVER = '/media-lab/example-bricks.jpg';
const SHOWN_ASPECTS: MediaProjectAspect[] = ['9:16', '4:5', '1:1', '16:9'];
/** 보낼 종류: 규칙(uploadKindOf)에 맞으면 그 종류. 맞지 않는 사진 · 영상도 보낸다 — 서버가 이유와 함께 "failed" 줄로 남긴다 (음원은 보내기 전에 막는다) */
const toPicked = (file: File): Picked => { const k = uploadKindOf(file); return { file, kind: k.ok ? k.kind : file.type.startsWith('video/') ? 'video' : 'image' }; };
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

export function NewProject({ works, samples, brands = [], tour = false, entry = null, loops = false }: { works: WizardWork[]; samples: Sample[]; brands?: BrandPreset[]; tour?: boolean; entry?: WizardEntry | null; loops?: boolean }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams(); const { toast } = useToast();
  const root = useRoot(); const photoMl = root.photoMode && root.mediaV2; // 촬영 연결 (D30): PHOTO_MODE · MEDIA_LAB_V2 둘 다 켜졌을 때만
  // 종류를 이미 아는 진입은 Type을 건너뛴다: 작품의 표지 · 갤러리 목적 = 이미지, 홍보 · ?log=1(Build Log) · ?template= = 영상, ?kind=image|video = 그것
  const deepLogUrl = sp.get('log') === '1' && sp.get('source') === 'work' && !!sp.get('work') && works.some((w) => w.id === sp.get('work') && (w.model !== 'none' || w.photos > 0));
  // ?choose=1 (Studio에서 사진을 올린 직후 "이 사진으로 만들기"): 작품에서 들어온 길이지만 형식은 아직 정하지 않았다 — "새로 만들기"부터
  const choosing = !!entry && sp.get('choose') === '1';
  const knownKind: MediaProjectKind | null = choosing ? null : entry ? entryKind(entry.intent) : deepLogUrl || isTemplateSlug(currentTemplate(sp.get('template') ?? '')) ? 'video' : isProjectKind(sp.get('kind')) ? (sp.get('kind') as MediaProjectKind) : null;
  const [kind, setKindState] = useState<MediaProjectKind>(knownKind ?? 'video');
  const image = kind === 'image';
  // 1 Source · 2 새로 만들기(추천 · 모든 형식) · 3 Setup. 작품 페이지에서 작품을 골라 들어오면(?source=work&work=) 고른 것으로 치고 Type부터, 종류를 아는 진입은 Type을 건너뛴다
  const preWork = sp.get('source') === 'work' && !!sp.get('work') && works.some((w) => w.id === sp.get('work')?.toLowerCase() && (w.model !== 'none' || w.photos > 0));
  const [step, setStep] = useState<1 | 2 | 3>(() => (choosing ? 2 : entry || deepLogUrl ? 3 : knownKind ? 1 : preWork ? 2 : 1));
  // 만들기 둘러보기 1~2단계: 처음 연 사람에게 한 번만 저절로 (로더의 tour), 위 오른쪽 ?로 다시. 둘러보기가 화면을 옮기고 이름을 채우므로 시작 때의 모습을 기억했다 닫을 때 돌려 놓는다
  const [touring, setTouring] = useState<'auto' | 'replay' | null>(null);
  const beforeTour = useRef<{ step: 1 | 2 | 3; title: string } | null>(null);
  const startTour = (kind: 'auto' | 'replay') => { beforeTour.current = { step, title }; setTouring(kind); };
  useEffect(() => { if (tour) startTour('auto'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const endTour = () => {
    const b = beforeTour.current; beforeTour.current = null; setTouring(null);
    if (b) { setStep(b.step); if (!touched.current) setTitle(b.title); }
  };
  const usable = works.filter((w) => w.model !== 'none' || w.photos > 0);
  // 샘플이 없으면 샘플 카드를 숨긴다. 쓸 수 있는 작품도 샘플도 없으면 사진과 동영상으로 시작한다 (첫걸음 안내를 함께)
  const nothing = usable.length === 0 && samples.length === 0;
  const [source, setSource] = useState<Source>(sp.get('source') === 'sample' && samples.length ? 'sample' : sp.get('source') === 'upload' ? 'upload' : sp.get('source') === 'photos' || nothing ? 'photos' : 'work');
  // ?source=work&work=<작품> (작품 페이지 · Work editor의 "Make a video"): 그 작품을 골라 둔다
  const [workId, setWorkId] = useState<string | null>(() => usable.find((w) => w.id === (entry?.workId ?? sp.get('work')?.toLowerCase()))?.id ?? usable[0]?.id ?? null);
  // 작품에서 들어온 그 작품을 그대로 쓰는 동안만 진입 흐름 (Build Log를 읽지 않고, 고른 사진 · 목적을 보낸다)
  const viaEntry = !!entry && source === 'work' && workId === entry.workId;
  // 이미지 + 3D 모델이 있는 작품이면 Source 다음에 "어떻게 만들까요?" (D30 A1 · A2): 지금 화면 그대로 / 3D 모델을 직접 촬영. ?how=1로 바로 열 수 있다 (촬영 화면의 ← 가 돌아오는 곳)
  const [how, setHow] = useState<How>(sp.get('how') === '1' ? 'shoot' : 'current');
  const sampleParam = sp.get('sample')?.toLowerCase(); // ?source=sample&sample=<샘플>&how=1 (샘플을 찍다가 ←로 돌아오는 곳)
  const [howOpen, setHowOpen] = useState(() => sp.get('how') === '1' && photoMl && !entry
    && (sp.get('source') === 'work' ? works.some((w) => w.id === sp.get('work')?.toLowerCase() && w.model === 'ready') : sp.get('source') === 'sample' && samples.some((s) => s.id === sampleParam)));
  const [sampleId, setSampleId] = useState<string | null>(samples.find((s) => s.id === sampleParam)?.id ?? samples[0]?.id ?? null);
  // Build Log 사진 (작품을 고르면 읽는다 — 늦게 온 옛 응답은 버린다). 처음에는 한도까지 모두 고른 상태 · 한도 밖은 잠긴다
  const [log, setLog] = useState<BuildLog>({ state: 'idle' }); const [picked, setPicked] = useState<string[]>([]); const [logTry, setLogTry] = useState(0);
  // ?log=1 (작품 페이지의 "Make a progress video"): Source 단계를 건너뛰고 Setup부터. 이 작품에 Build Log 사진이 없으면 Source 단계로 돌아온다
  const deepLog = useRef(sp.get('log') === '1' && sp.get('source') === 'work' && !!sp.get('work') && !!usable.find((w) => w.id === sp.get('work')));
  // 3D 모델이 있는 작품으로 영상을 만들 땐 사진을 고르게 하지 않는다 (주인 2026-12-24) — 사진을 달라고 온 길(?log=1 · 사진 템플릿 주소)만 Build Log를 읽는다
  const modelOnly = sp.get('log') !== '1' && !Object.hasOwn(PHOTO_TEMPLATES, currentTemplate(sp.get('template') ?? '')) && ['ready', 'converting'].includes(works.find((w) => w.id === workId)?.model ?? 'none');
  useEffect(() => {
    if (source !== 'work' || !workId || viaEntry || image || modelOnly) { setLog({ state: 'idle' }); return; }
    let live = true; setLog({ state: 'loading' });
    void listBuildLogPhotos(workId).then((r) => {
      if (!live) return;
      if ('error' in r) { setLog({ state: 'error' }); if (deepLog.current) { deepLog.current = false; setStep(1); } return; }
      setLog({ state: 'ready', photos: r.photos, posts: r.posts, workPhotos: r.workPhotos });
      setPicked(r.photos.slice(0, stepMax ?? PHYSICAL_CONFIG.maxPhotos).map((x) => x.mediaId));
      if (deepLog.current) { deepLog.current = false; if (!r.photos.length) setStep(1); }
    }).catch(() => { if (live) { setLog({ state: 'error' }); if (deepLog.current) { deepLog.current = false; setStep(1); } } });
    return () => { live = false; };
  }, [source, workId, logTry, image, modelOnly]);
  const [files, setFiles] = useState<File[]>([]);
  // 종류를 바꾸면: 화면비를 고르지 않았다면 그 종류의 처음 값으로, 이미지가 된 뒤에는 사진 한 장만 남긴다 (영상 · 음원 · 여러 장은 이미지에 쓰지 않는다)
  const setKind = (k: MediaProjectKind) => {
    setKindState(k);
    if (!aspectTouched.current) setAspect(k === 'image' ? IMAGE_ASPECT : '9:16');
    if (k === 'image') setFiles((f) => f.filter((x) => !isAudioFile(x) && !x.type.startsWith('video/')).slice(0, 1));
  };
  // 모델 파일 하나 (Upload a model). 고르자마자 이름 · 크기 · 파일 머리를 본다 — 안 되면 쉬운 말로, 파일은 담지 않는다
  const [model, setModel] = useState<File | null>(null); const [modelError, setModelError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // ?template=<공개 템플릿 slug> (템플릿 화면의 "Use template"): 그 템플릿으로 만든다. 모르는 slug면 서버의 기본 템플릿 (blank도 이 주소로만 — 화면에서 고르는 곳은 편집기 갤러리의 Blank 카드)
  const urlTemplate = currentTemplate(sp.get('template') ?? ''); // 지운 템플릿의 옛 주소는 옮겨 간 템플릿으로 (템플릿 통합 A)
  const template = isTemplateSlug(urlTemplate) ? urlTemplate : null;
  /** Technique Tutorial · Photo carousel로 시작하면 사진은 단계 한도(8장)까지만 고른다 (P3) */
  const stepMax = template === 'technique_tutorial' || template === 'photo_carousel' ? P3_CONFIG.steps.max : null;
  const [aspect, setAspect] = useState<MediaProjectAspect>(entry && !choosing ? ENTRY_PRESETS[entry.intent].aspect : knownKind === 'image' ? IMAGE_ASPECT : '9:16'); const aspectTouched = useRef(false);
  const imageSize = outputSize('image', aspect);
  const [title, setTitle] = useState(() => (entry ? (works.find((w) => w.id === entry.workId)?.title ?? '').slice(0, TITLE_MAX) : sp.get('log') === '1' && sp.get('source') === 'work' ? (works.find((w) => w.id === sp.get('work'))?.title ?? '').slice(0, TITLE_MAX) : '')); const touched = useRef(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  // "Use a saved kit" (ML-105): 고르지 않음('') 또는 내 프리셋
  const [brandId, setBrandId] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);
  // 휴대폰 · 태블릿은 영상을 720p까지 만든다 (내보내기의 capability 결론과 같은 규칙) — 미리 한 줄로. 서버가 그린 HTML과 어긋나지 않게 그린 뒤에 본다
  const [only720, setOnly720] = useState(false);
  useEffect(() => { setOnly720(isMobile(navigator as CapabilityEnv['navigator'])); }, []);

  const work = works.find((w) => w.id === workId) ?? null; const sample = samples.find((s) => s.id === sampleId) ?? null;
  // 샘플의 3D 모델도 같다 (찍으려는 순간 내 숨은 작품으로 가져온다 — adoptSample)
  const howable = photoMl && ((source === 'work' && !viaEntry && work?.model === 'ready') || (source === 'sample' && !!sample));
  const askHow = image && howable;
  // "새로 만들기"에서 사진을 골랐는데 만드는 방법을 먼저 묻는 경우: 고른 것을 기억했다가 "지금 화면 그대로"에서 만든다
  const pending = useRef<Example | FormatItem | null>(null);
  const howSubject: HowSubject | null = source === 'sample' ? (sample ? { title: sample.title, cover: sample.cover, line: sample.parts ? t('{n} parts', { n: t.num(sample.parts) }) : t('3D model') } : null)
    : work ? { title: work.title, cover: work.cover, line: howWorkLine(t, work) } : null;
  const shoot = async () => {
    if (source !== 'sample') { if (work) router.push(shootUrl(work.id)); return; }
    if (!sample || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await adoptSample(sample.id);
      if ('error' in r) { setError(t(r.error)); setHowOpen(false); goStep(3); return; }
      router.push(shootUrl(r.workId));
    } finally { setBusy(false); }
  };
  /** Source(와 Type)를 마친 뒤: 3D 모델이 있는 작품의 이미지는 먼저 만드는 방법을 묻는다 */
  const afterSource = (n: 1 | 2 | 3) => { if (n === 3 && askHow) { setError(null); setHowOpen(true); } else goStep(n); };
  // 고른 사진의 미리보기 주소 (화면을 떠나면 놓아준다)
  const fileUrl = useMemo(() => { const f = files.find((x) => x.type.startsWith('image/')); return f ? URL.createObjectURL(f) : null; }, [files]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  const cover = source === 'work' ? work?.cover ?? null : source === 'sample' ? sample?.cover ?? null : source === 'photos' ? fileUrl : null;
  const sourceName = source === 'work' ? work?.title : source === 'sample' ? sample?.title : source === 'upload' ? (model ? modelTitle(model.name) : t('3D model')) : t('Photos');
  // Build Log 모드: 읽은 사진이 있을 때 (한 장도 안 골랐고 3D 모델이 있으면 예전처럼 모델로). 대체 모드: 진행 글이 없거나 못 읽었을 때 — 작품 사진(날짜 없음)을 쓴다
  const logMode = source === 'work' && log.state === 'ready' && log.photos.length > 0;
  const logLoading = source === 'work' && !!workId && log.state === 'loading';
  const withLog = logMode && picked.length > 0;
  const ready1 = source === 'work' ? !!work && (work.model !== 'none' || work.photos > 0) && !logLoading && (!logMode || picked.length > 0 || work.model !== 'none') : source === 'sample' ? !!sample : source === 'photos' ? files.some((f) => !isAudioFile(f)) : !!model;
  // 이미지의 처음 이름은 "<출처> · Image" (영상은 출처 이름 그대로)
  const startTitle = (still = image) => { const n = (sourceName ?? t('Untitled')).slice(0, TITLE_MAX); return still ? t('{name} · Image', { name: n.slice(0, TITLE_MAX - 12) }).slice(0, TITLE_MAX) : n; };
  const goStep = (n: 1 | 2 | 3) => {
    if (n === 3 && !touched.current) setTitle(startTitle());
    if (n === 1 && !knownKind && image) setKind('video'); // 종류는 "새로 만들기"에서 고른다
    setError(null); setStep(n);
  };
  // 사진 · 동영상은 PHOTOS_MAX개, 음원은 AUDIO_PER_PROJECT개까지 (넘는 것은 받지 않는다)
  const addFiles = (list: FileList | null) => {
    if (!list) return;
    // 입력을 비우기 전에 꺼내 둔다 (갱신 함수는 나중에 돈다). 아이폰 기본 형식 HEIC 사진은 고르는 자리에서 이유와 해결 방법을 알리고 뺀다 (MOV 영상은 받는다)
    const no: NonNullable<ReturnType<typeof phoneFormatRefusal>>[] = [];
    let picked = Array.from(list).filter((f) => { const r = isAudioFile(f) ? null : phoneFormatRefusal(f); if (r) no.push(r); return !r; });
    for (const r of groupRefusals(no)) toast({ title: t(r.error, r.params), tone: 'danger' }); // 같은 이유는 한 번만
    if (image) {
      // 이미지는 사진 한 장 — 새로 고르면 바꿔 끼운다. 사진이 아닌 파일은 이유를 알리고 받지 않는다
      picked = picked.filter((f) => { const k = uploadKindOf(f, 'image'); if (!k.ok) toast({ title: t(k.error, k.params), tone: 'danger' }); return k.ok; }).slice(0, 1);
      if (picked.length) setFiles(picked);
      return;
    }
    setFiles((f) => { const all = [...f, ...picked]; return [...all.filter((x) => !isAudioFile(x)).slice(0, PHOTOS_MAX), ...all.filter(isAudioFile).slice(0, AUDIO_PER_PROJECT)]; });
  };
  const pickModel = async (f: File | null | undefined) => {
    if (!f) return;
    const bad = modelFileError(f) ?? modelContentError(f.name, new Uint8Array(await f.slice(0, 64 * 1024).arrayBuffer()));
    setModelError(bad); setModel(bad ? null : f);
  };

  // 고른 자료 (추천 규칙이 보는 것). 모델의 단계는 작품만 안다 — 올린 파일 · 샘플은 'unknown', 읽지 못한 모델은 없는 것으로
  const material: Material = source === 'work'
    ? { source, model: !work || work.model === 'none' || work.model === 'failed' || work.model === 'missing' ? 'none' : work.steps === null ? 'unknown' : work.steps ? 'steps' : 'no-steps', photos: work?.photos ?? 0, videos: 0, audio: 0, records: logMode ? picked.length : 0 }
    : source === 'photos'
      ? { source, model: 'none', photos: files.filter((f) => !isAudioFile(f) && !f.type.startsWith('video/')).length, videos: files.filter((f) => f.type.startsWith('video/')).length, audio: files.filter(isAudioFile).length, records: 0 }
      : { source, model: 'unknown', photos: 0, videos: 0, audio: 0, records: 0 };
  // 올리기 직후 제안에서 왔으면 추천은 방금 올린 사진만 보고 고른다 (모든 형식은 작품의 3D 모델까지 본다)
  const uploaded = choosing && viaEntry && entry ? Math.max(1, entry.photos.filter((p) => p.kind === 'image').length) : 0;
  const picks = ready1 ? recommend(uploaded ? { ...material, model: 'none', photos: uploaded, records: 0 } : material) : [];
  const catalog = formatCatalog(uploaded ? { ...material, photos: uploaded } : material, { loops });
  const thumb = uploaded ? entry!.photos.find((p) => p.kind === 'image')?.url ?? work?.cover ?? null : cover;
  // assets_selected (PRD 6): 자료를 고르고 "새로 만들기"에 왔을 때, 고른 자료마다 한 번
  const selected = useRef('');
  const markSelected = () => {
    const key = [source, workId, sampleId, model?.name, ...files.map((f) => f.name)].join('|');
    if (selected.current !== key) { selected.current = key; sendAssetsSelected(source); }
  };
  useEffect(() => { if (step === 2 && ready1) markSelected(); }, [step, ready1, source, workId, sampleId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [dims, setDims] = useState<string | null>(null);
  useEffect(() => {
    setDims(null);
    if (!thumb || (source !== 'photos' && !uploaded)) return;
    let live = true; const img = new window.Image(); img.onload = () => { if (live) setDims(`${img.naturalWidth}×${img.naturalHeight}`); }; img.src = thumb;
    return () => { live = false; };
  }, [thumb, source, uploaded]);
  const visual = files.filter((f) => !isAudioFile(f));
  const sourceCard = {
    thumb,
    name: uploaded ? t('The photo you just added') : source === 'photos' ? visual[0]?.name ?? t('Photos') : sourceName ?? t('Untitled'),
    meta: (uploaded ? [t.plural(uploaded, 'photo'), dims, work?.title]
      : source === 'photos' ? [material.photos ? t.plural(material.photos, 'photo') : null, material.videos ? t.plural(material.videos, 'video') : null, visual.length === 1 ? dims : null]
      : source === 'work' ? [work ? workLine(t, work) : null]
      : source === 'sample' ? [sample?.parts ? t('{n} parts', { n: t.num(sample.parts) }) : t('3D model')]
      : [model ? mb(model.size) : null]).filter(Boolean).join(' · '),
  };

  /** pick: "새로 만들기"에서 고른 것 — 이름 · 화면비를 묻지 않고 바로 초안을 만든다 */
  const create = async (pick?: { format: Example['format']; template: string | null; aspect?: MediaProjectAspect }) => {
    if (busy) return;
    // 웹 투어: 관람 포인트를 찍을 사진 작업을 만들고 포인트 편집기로 간다 (사진 한 장만 올렸으면 이미지 작업, 그 밖에는 사진을 모두 담는 영상 작업)
    const tourPick = pick?.format === 'tour';
    const onePhoto = source === 'photos' && files.length === 1 && files[0]!.type.startsWith('image/');
    const k: MediaProjectKind = pick ? (pick.format === 'photo' || (tourPick && onePhoto) ? 'image' : 'video') : kind;
    const still = k === 'image';
    const cards = pick?.format === 'carousel';
    const chosen = pick?.template ?? null;
    const ratio: MediaProjectAspect = !pick ? aspect : pick.aspect ?? (still || cards || tourPick ? IMAGE_ASPECT : '9:16');
    const name = !pick || touched.current ? title : startTitle(still);
    const log3 = withLog && !still ? (cards ? picked.slice(0, P3_CONFIG.steps.max) : picked) : null;
    // 올리기 직후 제안은 목적(intent)을 고른 형식에 맞춘다 (영상을 골랐으면 홍보 영상)
    const intent: EntryIntent | null = entry ? (choosing && !still ? 'promo' : entry.intent) : null;
    markSelected(); // "새로 만들기"를 거치지 않는 길(작품에서 바로 Setup)은 여기서
    setBusy(true); setError(null);
    try {
      let form: FormData | null = null;
      if (source === 'photos') {
        // 음원은 이 브라우저에서 먼저 풀어 본다 (들을 수 없는 파일은 보내지 않고 알린다). 영상은 첫 화면 · 길이를 함께. 형식 · 크기는 서버가 다시 본다
        const checks = files.map((f) => (isAudioFile(f) ? uploadKindOf(f, 'audio') : null));
        const r = await uploadForm(files.filter((_, i) => checks[i]?.ok !== false).map(toPicked));
        const problems = [...checks.flatMap((k) => (k && !k.ok ? [t(k.error, k.params)] : [])), ...r.refused.map((x) => t(x.error, x.params))];
        if (problems.length) { setError(problems.join(' ')); return; }
        form = r.form;
      }
      if (source === 'upload' && model) { form = new FormData(); form.append('model', model); }
      // 사진 템플릿 (실물 창작자 P1): Build Log로 시작하면 3장 이상은 Build Timelapse, 딱 2장은 Before & After를 골라 둔다. ?template=이 있으면 그것이 먼저.
      // 진행 글이 없는 작품은 작품 사진(날짜 없음)이 3장 이상일 때만 — 3D 모델이 있는 작품의 기본(시네마틱)은 그대로 둔다
      const start = still || source !== 'work' ? null : withLog ? startTemplateFor(picked.length) : log.state === 'ready' && !logMode && work?.model === 'none' ? startTemplateFor(work.photos) : null;
      // 작품에서 들어왔으면 목적에 맞는 템플릿 (media-entry-config entryTemplate — 고른 사진이 있을 때만 사진 템플릿, 아니면 기본)
      const startSlug = still ? null : viaEntry && entry ? entryTemplate(intent!, entry.photos.filter((p) => p.kind === 'image').length) : start ? start.replace(/-/g, '_') : null;
      const r = await createMediaProject({ kind: k, source, workId: source === 'work' ? workId : undefined, sampleId: source === 'sample' ? sampleId : undefined, aspect: ratio, title: name, ...(brandId ? { brandId } : {}),
        ...(still ? {} : template ? { template } : chosen ? { template: chosen } : startSlug ? { template: startSlug } : {}), ...(log3 ? { buildLog: log3 } : {}),
        ...(viaEntry && entry ? { entry: { intent: intent!, origin: entry.origin }, ...(entry.photos.length ? { mediaIds: entry.photos.map((p) => p.id) } : {}) } : {}) }, form);
      if ('error' in r) { setError(t(r.error, { n: PROJECTS_MAX })); return; }
      if (r.warnings.length) toast({ title: t('Some files couldn’t be added'), description: r.warnings.join(' '), tone: 'info' });
      if (r.hevc?.length) toast({ title: t(HEVC_NOTICE, { name: r.hevc.join(', ') }), tone: 'info' });
      // 모델이 있으면 파일 확인(?auto=1)이 진행 · 경고를 보이고, 알릴 것이 없으면 거기서 편집기로 넘어간다. 사진 · 동영상만이면 바로 편집기
      // 웹 투어는 사진 위에 찍으니 모델 파일 확인을 거치지 않고 바로 관람 포인트 편집기로
      router.push(`/studio/media/projects/${r.id}/${tourPick ? 'edit?points=1&tour=1' : newProjectLanding(source, work?.model ?? null) === 'check' ? 'check?auto=1' : 'edit'}`);
    } finally { setBusy(false); }
  };

  const pick = (p: Example | FormatItem) => {
    if (p.format === 'photo' && howable) { pending.current = p; setKind('image'); setError(null); setHowOpen(true); return; }
    void create(p);
  };
  const fix = (a: FixAction) => {
    if (a === 'turn-video') { void create({ format: 'video', template: TURN_TEMPLATE }); return; }
    setSource(a === 'add-model' ? 'upload' : 'photos'); goStep(1);
  };
  /** "직접 설정하기": 이름 · 화면비 · 저장한 킷을 먼저 정한다 */
  const setup = (k: 'video' | 'image') => {
    setKind(k); setError(null);
    if (!touched.current) setTitle(startTitle(k === 'image'));
    if (k === 'image' && howable) { pending.current = null; setHowOpen(true); } else setStep(3);
  };
  const steps: [1 | 2 | 3, string][] = [[1, 'Source'], [2, 'Type'], [3, 'Setup']];
  if (howOpen && howSubject && askHow) return (
    <div className="lf-stack lf-mnew lf-mwiz">
      <div className="lf-row lf-row--between">
        <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{t('New media')}</span></nav>
      </div>
      <HowStep work={howSubject} how={how} onHow={setHow} heading={heading} onBack={() => { pending.current = null; setHowOpen(false); goStep(knownKind ? 1 : 2); }} onChangeWork={() => { pending.current = null; setHowOpen(false); goStep(1); }}
        onCurrent={() => { const p = pending.current; pending.current = null; setHowOpen(false); if (p) { setStep(2); void create(p); } else goStep(3); }} onShoot={() => void shoot()} />
    </div>
  );
  return (
    <div className="lf-stack lf-mnew lf-mwiz">
      <div className="lf-row lf-row--between lf-mwiz__top" data-newk={step === 2 || undefined}>
        <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}>
          {viaEntry && entry && work && <><Link href={entry.back} className="lf-mentry__back" aria-label={t('Back to {work}', { work: work.title })} data-testid="media-entry-back"><ChevronLeft size={16} aria-hidden /><span className="lf-clamp1">{work.title}</span></Link><span aria-hidden>·</span></>}
          <Link href="/studio/media">{step === 2 ? t('Media') : t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{step === 2 ? t('Make something new') : t('New project')}</span></nav>
        <Tooltip content={t('Replay the tour')}><IconButton variant="ghost" aria-label={t('Replay the tour')} icon={<CircleHelp size={18} />} onClick={() => startTour('replay')} aria-haspopup="dialog" data-testid="tour-replay" /></Tooltip>
      </div>
      <WizardTour open={touring !== null} auto={touring === 'auto'} ready={ready1} onClose={endTour} goStep={(n) => goStep(n === 1 ? 1 : 3)} />
      {step !== 2 && <ol className="lf-mwiz__steps" aria-label={t('Steps')}>
        {steps.map(([n, l]) => <li key={n} aria-current={step === n ? 'step' : undefined} data-done={step > n || undefined}><span aria-hidden>{step > n ? <Check size={12} /> : n}</span>{t(l)}</li>)}
      </ol>}

      {step === 2 && (
        <KindStep source={sourceCard} material={material} examples={picks} catalog={catalog} heading={heading} busy={busy} waiting={logLoading} error={error}
          onBack={() => { if (choosing && viaEntry && entry) router.push(entry.back); else goStep(1); }} onChange={() => goStep(1)} onPick={pick} onFix={fix} onSetup={setup} />
      )}

      {step === 1 && <>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('What do you want to start from?')}</h1>
          <p className="lf-muted">{t('Your original files and works are never changed. The project works on a copy.')}</p>
        </div>
        {nothing && (
          <section className="lf-panel lf-row" style={{ alignItems: 'flex-start' }} role="note" data-testid="mv2-first-step">
            <Info size={18} aria-hidden /><span>{t('You don’t have a work to start from yet. Add photos or videos of your build to begin.')}</span>
          </section>
        )}
        <div className={samples.length ? 'lf-mwiz__cards' : 'lf-mwiz__cards lf-mwiz__cards--3'} role="radiogroup" aria-label={t('Start from')}>
          {([['work', Folder, 'One of my works', 'Use the 3D model and photos from a work in Lefa.'], ['upload', Upload, 'Upload a model', 'BrickLink Studio (.io) or LDraw (.ldr, .mpd) files.'],
            image ? (['photos', Images, 'A photo', 'One photo of your real build. No 3D file needed.'] as const) : (['photos', Images, 'Photos and videos', 'Your real build, filmed or photographed. No 3D file needed.'] as const),
            ['sample', Play, 'Try a sample', 'Start from a ready-made model to see how it works.']] as const).filter(([k]) => k !== 'sample' || samples.length > 0).map(([k, Icon, name, desc]) => {
            return (
              <label key={k} className="lf-mwiz__card" data-on={source === k || undefined}>
                <input type="radio" name="mv2-source" className="lf-visually-hidden" value={k} checked={source === k} onChange={() => setSource(k)} />
                <span className="lf-mwiz__icon" aria-hidden><Icon size={18} /></span>
                <b>{t(name)}</b>
                <span className="lf-caption">{t(desc)}</span>
              </label>
            );
          })}
        </div>

        {source === 'work' && (
          <section className="lf-panel lf-stack" aria-labelledby="mv2-works">
            <b id="mv2-works">{t('Choose a work')}</b>
            {works.length === 0 ? <p className="lf-muted">{samples.length ? t('No works yet. Add a work first, or start from photos or a sample.') : t('No works yet. Add a work first, or start from photos.')}</p> : (
              <div className="lf-mwiz__list" role="radiogroup" aria-labelledby="mv2-works">
                {works.map((w) => {
                  const off = w.model === 'none' && w.photos === 0;
                  return (
                    <label key={w.id} className="lf-mwiz__row" data-on={workId === w.id || undefined} data-off={off || undefined}>
                      <input type="radio" name="mv2-work" className="lf-visually-hidden" value={w.id} checked={workId === w.id} disabled={off} onChange={() => setWorkId(w.id)} />
                      <span className="lf-mwiz__thumb">{w.cover ? <img src={w.cover} alt="" loading="lazy" /> : <Box size={18} aria-hidden />}</span>
                      <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{w.title}</b><span className="lf-caption">{off ? t('No 3D model or photos yet') : workLine(t, w)}</span></span>
                    </label>
                  );
                })}
              </div>
            )}
            <p className="lf-caption">{image ? t('Only your own works are listed. A private work stays private: the image isn’t shared unless you choose to.') : t('Only your own works are listed. A private work stays private: the video isn’t shared unless you choose to.')}</p>
          </section>
        )}
        {photoMl && image && source === 'work' && work && work.model !== 'ready' && work.model !== 'converting' && (
          <section className="lf-panel lf-stack" role="note" data-testid="photo-no-model">
            <b>{t('{title} has no 3D model yet', { title: work.title })}</b>
            <p className="lf-caption">{t('To shoot the 3D model, add one in Work editor › Overview first. You can still make an image from the photos.')}</p>
            <span><LinkButton href={`/studio/projects/${work.id}`} variant="secondary" size="sm">{t('Open Work editor')}</LinkButton></span>
          </section>
        )}
        {source === 'work' && work && (
          <>
            {log.state === 'loading' && <p className="lf-panel lf-muted" role="status" data-testid="buildlog-loading">{t('Loading photos…')}</p>}
            {log.state === 'error' && (
              <section className="lf-panel lf-row lf-row--between lf-pc-state" role="alert" data-testid="buildlog-error">
                <span>{t('Couldn’t load the Build Log photos. Try again.')}</span>
                <Button size="sm" variant="secondary" onClick={() => setLogTry((n) => n + 1)}>{t('Try again')}</Button>
              </section>
            )}
            {log.state === 'ready' && log.photos.length > 0 && <ShootTip afterHide={() => heading.current?.focus()} />}
            {log.state === 'ready' && log.photos.length > 0 && (
              <PhotoChooser photos={log.photos.map((x) => ({ id: x.mediaId, url: x.url, date: x.date, width: x.width, height: x.height }))} selected={picked} onChange={setPicked} max={stepMax ?? PHYSICAL_CONFIG.maxPhotos}
                title={t('Build Log photos ({n})', { n: log.photos.length })} note={t('Oldest first, from your progress posts. Photos from hidden posts are left out.')}
                {...(stepMax ? { limitNote: t('{max} steps is the most. Remove one to add another.', { max: stepMax }) } : {})} />
            )}
            {log.state === 'ready' && log.photos.length === 0 && log.posts === 0 && (
              <section className="lf-panel lf-stack lf-pc-state" data-testid="buildlog-no-posts">
                <b>{t('No progress posts yet')}</b>
                {work.photos > 0 && <p className="lf-caption">{t('Your work’s {n} photos are used instead. They have no dates, so there are no day labels.', { n: work.photos })}</p>}
                <span><LinkButton href={`/studio/posts/new?project=${work.id}`} variant="secondary">{t('Write a progress post')}</LinkButton></span>
              </section>
            )}
            {log.state === 'ready' && log.photos.length === 0 && log.posts > 0 && (
              <section className="lf-panel lf-stack lf-pc-state" data-testid="buildlog-no-photos">
                <b>{t('No photos yet')}</b>
                <p className="lf-caption">{t('Add photos to a progress post, then they show up here.')}</p>
                <span><LinkButton href={`/studio/posts/new?project=${work.id}`} variant="secondary">{t('Write a progress post')}</LinkButton></span>
              </section>
            )}
          </>
        )}
        {source === 'upload' && (
          <section className="lf-panel lf-stack" aria-labelledby="mv2-model">
            <b id="mv2-model">{t('Add a model file')}</b>
            <label className="lf-mwiz__drop" data-drag={dragging || undefined}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); void pickModel(e.dataTransfer.files[0]); }}>
              <Upload size={18} aria-hidden /><span>{t('Choose a file or drop it here')}</span>
              <input type="file" accept={MODEL_EXTENSIONS.join(',')} className="lf-visually-hidden" data-testid="mv2-model-input" onChange={(e) => { void pickModel(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
            </label>
            <span className="lf-caption">{t('BrickLink Studio (.io) or LDraw (.ldr, .mpd), up to 64 MB.')}</span>
            {model && (
              <ul className="lf-mwiz__files" aria-label={t('Chosen files')}>
                <li><Box size={16} aria-hidden /><span className="lf-clamp1">{model.name}</span><span className="lf-caption">{mb(model.size)}</span>
                  <IconButton variant="ghost" size="sm" icon={<X size={14} />} aria-label={t.ctx('Remove {name}', 'list', { name: model.name })} onClick={() => setModel(null)} /></li>
              </ul>
            )}
            {modelError && <p className="lf-field-error" role="alert">{t(modelError)}</p>}
            <p className="lf-caption">{t('The file stays private to you. It isn’t added to your works, and we read it after you create the project.')}</p>
          </section>
        )}
        {source === 'photos' && (
          <section className="lf-panel lf-stack" aria-labelledby="mv2-files">
            <b id="mv2-files">{image ? t('Add a photo') : t('Add photos and videos')}</b>
            <ShootTip afterHide={() => heading.current?.focus()} />
            <label className="lf-mwiz__drop">
              <Upload size={18} aria-hidden /><span>{image ? t('Choose a photo') : t('Choose files')}</span>
              <input type="file" multiple={!image} accept={image ? UPLOAD_ACCEPT.image : `image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,.mov,video/webm,${AUDIO_ACCEPT}`} className="lf-visually-hidden" data-testid={image ? 'mv2-photo-input' : undefined} onChange={(e) => { addFiles(e.currentTarget.files); e.currentTarget.value = ''; }} />
            </label>
            {image ? <span className="lf-caption">{t('A JPEG, PNG, WebP or GIF photo up to 20 MB.')}</span> : <>
              <span className="lf-caption">{t('JPEG, PNG, WebP or GIF photos up to 20 MB, MP4, MOV or WebM videos up to 100 MB. Up to {n} files.', { n: PHOTOS_MAX })}</span>
              <span className="lf-caption">{t('You can add music too. The first music file plays under the video.')} {t(AUDIO_NOTE, { mb: AUDIO_MAX_MB, n: AUDIO_PER_PROJECT })}</span>
            </>}
            {files.length > 0 && (
              <ul className="lf-mwiz__files" aria-label={t('Chosen files')}>
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`}><span className="lf-clamp1">{f.name}</span><span className="lf-caption">{mb(f.size)}</span>
                    <IconButton variant="ghost" size="sm" icon={<X size={14} />} aria-label={t.ctx('Remove {name}', 'list', { name: f.name })} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} /></li>
                ))}
              </ul>
            )}
          </section>
        )}
        {source === 'sample' && (
          <section className="lf-panel lf-stack" aria-labelledby="mv2-samples">
            <b id="mv2-samples">{t('Choose a sample')}</b>
            <div className="lf-mwiz__list" role="radiogroup" aria-labelledby="mv2-samples">
              {samples.map((s) => (
                <label key={s.id} className="lf-mwiz__row" data-on={sampleId === s.id || undefined}>
                  <input type="radio" name="mv2-sample" className="lf-visually-hidden" value={s.id} checked={sampleId === s.id} onChange={() => setSampleId(s.id)} />
                  <span className="lf-mwiz__thumb">{s.cover ? <img src={s.cover} alt="" loading="lazy" /> : <Box size={18} aria-hidden />}</span>
                  <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{s.title}</b><span className="lf-caption">{s.parts ? t('{n} parts', { n: t.num(s.parts) }) : t('3D model')}</span></span>
                </label>
              ))}
            </div>
          </section>
        )}
        <div className="lf-mwiz__bar"><span /><Button variant="primary" trailingIcon={<ArrowRight size={16} />} disabled={!ready1} onClick={() => afterSource(knownKind ? 3 : 2)}>{t('Continue')}</Button></div>
      </>}

      {step === 3 && <>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('Name it and pick an aspect ratio')}</h1>
          <p className="lf-muted">{t('You can change the aspect ratio any time.')}</p>
        </div>
        {viaEntry && entry && work && (
          <section className="lf-panel lf-mentry" aria-label={t('Source')} data-testid="media-entry-source">
            <span className="lf-mwiz__thumb">{(entry.photos.find((p) => p.kind === 'image')?.url ?? work.cover) ? <img src={entry.photos.find((p) => p.kind === 'image')?.url ?? work.cover!} alt="" /> : <Box size={18} aria-hidden />}</span>
            <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
              <b className="lf-clamp1">{t('From {work}', { work: work.title })} · {t.ctx(ENTRY_PRESETS[entry.intent].label, 'media entry')}</b>
              <span className="lf-caption" data-testid="media-entry-photos">{entry.photos.length ? t('{photos} you picked', { photos: t.plural(entry.photos.length, 'photo') }) : work.photos ? t('All {photos} in this work', { photos: t.plural(work.photos, 'photo') }) : t('The 3D model of this work')}</span>
              <span className="lf-caption">{t('Uses what’s already in your work, so nothing is uploaded again. The result goes into this work only when you apply it.')}</span>
            </span>
            <Button variant="secondary" size="sm" onClick={() => goStep(2)}>{t('Change')}</Button>
          </section>
        )}
        <div className="lf-mwiz__setup">
          <div className="lf-stack" style={{ gap: 20 }}>
            <Field label={t('Project name')}><Input value={title} maxLength={TITLE_MAX} onChange={(e) => { touched.current = true; setTitle(e.currentTarget.value); }} /></Field>
            {withLog && <p className="lf-caption" data-testid="buildlog-summary">{t('{n} Build Log photos', { n: picked.length })}</p>}
            <fieldset className="lf-mwiz__set"><legend>{t('Aspect ratio')}</legend>
              <div className="lf-mwiz__aspects">
                {SHOWN_ASPECTS.filter((a) => (PROJECT_ASPECTS as readonly string[]).includes(a)).map((a) => (
                  <label key={a} className="lf-mwiz__aspect" data-on={aspect === a || undefined}>
                    <input type="radio" name="mv2-aspect" className="lf-visually-hidden" value={a} checked={aspect === a} onChange={() => { aspectTouched.current = true; setAspect(a); }} />
                    <b>{a}</b><span className="lf-caption">{t(ASPECT_USE[a])}</span>
                    {image && <span className="lf-caption" data-testid="image-size">{t('{w} × {h} px', { w: outputSize('image', a).width, h: outputSize('image', a).height })}</span>}
                  </label>
                ))}
              </div>
              {only720 && !image && <p className="lf-caption" data-testid="wizard-max-quality">{t(DEVICE_720P_NOTE)}</p>}
            </fieldset>
            {!image && <p className="lf-caption" data-testid="wizard-length-note">{t('The length is set to fit the template. You can change it in the editor.')}</p>}
            <BrandPick brands={brands} value={brandId} onChange={setBrandId} />
          </div>
          <div className="lf-stack lf-mwiz__preview" aria-label={t('Preview')}>
            <b>{t('Preview')}</b>
            <div className="lf-mwiz__stage"><span className="lf-mwiz__frame" data-wide={aspect === '16:9' || aspect === '1:1' || undefined} style={{ aspectRatio: aspect.replace(':', ' / ') }}>
              {cover ? <img src={cover} alt="" /> : <Box size={24} aria-hidden />}<span className="lf-mwiz__caption">{sourceName}</span>
            </span></div>
            {image && <span className="lf-caption" data-testid="image-size-note">{t('{w} × {h} px · PNG or JPG', { w: imageSize.width, h: imageSize.height })}</span>}
          </div>
        </div>
        {error && <p className="lf-field-error" role="alert">{error}</p>}
        <div className="lf-mwiz__bar">
          <Button variant="secondary" onClick={() => goStep(knownKind ? 1 : 2)}>{t('Back')}</Button>
          {image && <span className="lf-caption lf-mkind__hint">{t('Next, you’ll finish the image in the editor.')}</span>}
          <Button variant="primary" leadingIcon={<Plus size={16} />} loading={busy} disabled={!title.trim() || logLoading} onClick={() => void create()}>{t('Create project')}</Button>
        </div>
      </>}
    </div>
  );
}
