// Media Lab v2 · 새 프로젝트 3단계 (D4 MLS02a Source · MLS02b Purpose · MLS02c Setup). Back을 눌러도 고른 것 · 적은 것은 남는다.
// Source: 내 작품(주인 것만 — 서버가 다시 확인) · 모델 파일(.io · .ldr · .mpd, 64 MB까지 — 이름 · 크기 · 파일 머리를 고를 때 보고 서버가 다시 본다. 숨은 비공개 작품의 첫 버전이 된다)
//   · 사진과 동영상(기존 업로드 확인을 그대로, 음원도 함께 고를 수 있다 — 첫 음원이 영상에 깔린다) · 샘플(샘플 작품이 있을 때만).
// 만들면 파일 확인(/studio/media/projects/:id/check)으로 간다. 원본 작품 · 파일은 바꾸지 않는다 — 프로젝트는 복사본을 가리킨다
import { ArrowRight, Box, Check, Folder, Images, Info, Play, Plus, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Field, IconButton, Input, useToast } from 'ultima-ds';
import { createMediaProject } from '@/actions/media-projects';
import Link from '@/components/Link';
import { useT, type T } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { AUDIO_ACCEPT, AUDIO_MAX_MB, AUDIO_NOTE, AUDIO_PER_PROJECT, MODEL_EXTENSIONS, PHOTOS_MAX, PROJECTS_MAX, isAudioFile, PROJECT_ASPECTS, PROJECT_DURATIONS, PURPOSES, DIRECTOR_TEMPLATES, TEMPLATES, TITLE_MAX, modelContentError, modelFileError, modelTitle, templateOf, uploadKindOf, type MediaProjectAspect, type MediaPurpose } from '@api/lib/media-project-config';
import type { WizardWork } from '@api/lib/media-projects';
import { LogoPick } from '@/components/media/LogoPick';
import { BrandPick } from '@/components/media/BrandPresets';
import type { BrandPreset } from '@api/lib/media-brands';
import { DEVICE_720P_NOTE, isMobile, type CapabilityEnv } from '@api/lib/media-export/capability';
import { uploadForm, type Picked } from '@/lib/media/upload';

type Sample = { id: string; title: string; cover: string | null; parts: number | null };
type Source = 'work' | 'upload' | 'photos' | 'sample';

const VIS: Record<string, string> = { public: 'Public', unlisted: 'Link-only', private: 'Private' };
/** "3D model v4 · 3 photos · Public" */
const workLine = (t: T, w: WizardWork) => [
  w.model === 'ready' ? t('3D model v{n}', { n: w.version ?? 1 }) : w.model === 'converting' ? t('3D model being prepared') : w.model === 'failed' ? t('3D model couldn’t be read') : null,
  w.photos ? t.plural(w.photos, 'photo') : null,
  w.status === 'published' ? t(VIS[w.visibility] ?? w.visibility) : w.status === 'draft' ? t('Private draft') : t('Private'),
].filter(Boolean).join(' · ');
const PURPOSE: Record<MediaPurpose, [string, string, string]> = {
  showcase: ['Showcase', 'Slow orbit and a clean reveal', 'studio_dark'],
  build: ['Build', 'Bricks assemble, then a spin', 'studio_light'],
  instructions: ['Instructions', 'Cover, facts and where to get it', 'warm_paper'],
  technical: ['Technical', 'Explode and highlight parts', 'brick_red'],
  blank: ['Blank', 'Start empty', 'studio_dark'],
};
const ASPECT_USE: Record<MediaProjectAspect, string> = { '9:16': 'Reels, Shorts, TikTok', '4:5': 'Instagram feed', '1:1': 'Square', '16:9': 'YouTube, websites' };
const SHOWN_ASPECTS: MediaProjectAspect[] = ['9:16', '4:5', '1:1', '16:9'];
/** 보낼 종류: 규칙(uploadKindOf)에 맞으면 그 종류. 맞지 않는 사진 · 영상도 보낸다 — 서버가 이유와 함께 "failed" 줄로 남긴다 (음원은 보내기 전에 막는다) */
const toPicked = (file: File): Picked => { const k = uploadKindOf(file); return { file, kind: k.ok ? k.kind : file.type.startsWith('video/') ? 'video' : 'image' }; };
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

export function NewProject({ works, samples, brands = [] }: { works: WizardWork[]; samples: Sample[]; brands?: BrandPreset[] }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams(); const { toast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const usable = works.filter((w) => w.model !== 'none' || w.photos > 0);
  // 샘플이 없으면 샘플 카드를 숨긴다. 쓸 수 있는 작품도 샘플도 없으면 사진과 동영상으로 시작한다 (첫걸음 안내를 함께)
  const nothing = usable.length === 0 && samples.length === 0;
  const [source, setSource] = useState<Source>(sp.get('source') === 'sample' && samples.length ? 'sample' : sp.get('source') === 'upload' ? 'upload' : sp.get('source') === 'photos' || nothing ? 'photos' : 'work');
  // ?source=work&work=<작품> (작품 페이지 · Work editor의 "Make a video"): 그 작품을 골라 둔다
  const [workId, setWorkId] = useState<string | null>(() => usable.find((w) => w.id === sp.get('work'))?.id ?? usable[0]?.id ?? null);
  const [sampleId, setSampleId] = useState<string | null>(samples[0]?.id ?? null);
  const [files, setFiles] = useState<File[]>([]);
  // 모델 파일 하나 (Upload a model). 고르자마자 이름 · 크기 · 파일 머리를 본다 — 안 되면 쉬운 말로, 파일은 담지 않는다
  const [model, setModel] = useState<File | null>(null); const [modelError, setModelError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  // ?template=<공개 템플릿 slug> (템플릿 화면의 "Use template"): 그 템플릿의 목적을 골라 둔다. 모르는 slug면 Showcase
  const [purpose, setPurpose] = useState<MediaPurpose>(() => { const p = templateOf((sp.get('template') ?? '').replace(/-/g, '_')).purpose; return p === 'blank' ? 'showcase' : p; });
  // 디렉터 템플릿(Hero Reveal 등)을 골라 왔으면 그 목적일 때만 그 템플릿으로 만든다 — 목적을 바꾸면 목적의 기본 템플릿
  const urlTemplate = (sp.get('template') ?? '').replace(/-/g, '_');
  const director = Object.hasOwn(DIRECTOR_TEMPLATES, urlTemplate) && DIRECTOR_TEMPLATES[urlTemplate]!.purpose === purpose ? { slug: urlTemplate, ...DIRECTOR_TEMPLATES[urlTemplate]! } : null;
  const [aspect, setAspect] = useState<MediaProjectAspect>('9:16');
  const [duration, setDuration] = useState<number>(20);
  const [title, setTitle] = useState(''); const touched = useRef(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const [logo, setLogo] = useState<File | null>(null);
  // "Use brand" (ML-105): 고르지 않음('') 또는 내 프리셋
  const [brandId, setBrandId] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);
  // 휴대폰 · 태블릿은 영상을 720p까지 만든다 (내보내기의 capability 결론과 같은 규칙) — 미리 한 줄로. 서버가 그린 HTML과 어긋나지 않게 그린 뒤에 본다
  const [only720, setOnly720] = useState(false);
  useEffect(() => { setOnly720(isMobile(navigator as CapabilityEnv['navigator'])); }, []);

  const work = works.find((w) => w.id === workId) ?? null; const sample = samples.find((s) => s.id === sampleId) ?? null;
  // 고른 사진의 미리보기 주소 (화면을 떠나면 놓아준다)
  const fileUrl = useMemo(() => { const f = files.find((x) => x.type.startsWith('image/')); return f ? URL.createObjectURL(f) : null; }, [files]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  const cover = source === 'work' ? work?.cover ?? null : source === 'sample' ? sample?.cover ?? null : source === 'photos' ? fileUrl : null;
  const sourceName = source === 'work' ? work?.title : source === 'sample' ? sample?.title : source === 'upload' ? (model ? modelTitle(model.name) : t('3D model')) : t('Photos');
  const ready1 = source === 'work' ? !!work && (work.model !== 'none' || work.photos > 0) : source === 'sample' ? !!sample : source === 'photos' ? files.some((f) => !isAudioFile(f)) : !!model;
  const goStep = (n: 1 | 2 | 3) => {
    if (n === 3 && !touched.current) setTitle(`${sourceName ?? t('Untitled')} · ${t(PURPOSE[purpose][0])}`.slice(0, TITLE_MAX));
    setError(null); setStep(n);
  };
  // 사진 · 동영상은 PHOTOS_MAX개, 음원은 AUDIO_PER_PROJECT개까지 (넘는 것은 받지 않는다)
  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list); // 입력을 비우기 전에 꺼내 둔다 (갱신 함수는 나중에 돈다)
    setFiles((f) => { const all = [...f, ...picked]; return [...all.filter((x) => !isAudioFile(x)).slice(0, PHOTOS_MAX), ...all.filter(isAudioFile).slice(0, AUDIO_PER_PROJECT)]; });
  };
  const pickModel = async (f: File | null | undefined) => {
    if (!f) return;
    const bad = modelFileError(f) ?? modelContentError(f.name, new Uint8Array(await f.slice(0, 64 * 1024).arrayBuffer()));
    setModelError(bad); setModel(bad ? null : f);
  };

  const create = async () => {
    if (busy) return;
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
      if (logo) { form ??= new FormData(); form.append('logo', logo); }
      const r = await createMediaProject({ source, workId: source === 'work' ? workId : undefined, sampleId: source === 'sample' ? sampleId : undefined, purpose, aspect, duration, title, ...(brandId ? { brandId } : {}), ...(director ? { template: director.slug } : {}) }, form);
      if ('error' in r) { setError(t(r.error, { n: PROJECTS_MAX })); return; }
      if (r.warnings.length) toast({ title: t('Some files couldn’t be added'), description: r.warnings.join(' '), tone: 'info' });
      router.push(`/studio/media/projects/${r.id}/check`);
    } finally { setBusy(false); }
  };

  const steps: [1 | 2 | 3, string][] = [[1, 'Source'], [2, 'Purpose'], [3, 'Setup']];
  return (
    <div className="lf-stack lf-mnew lf-mwiz">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media')}</Link><span aria-hidden>›</span><span aria-current="page">{t('New project')}</span></nav>
      <ol className="lf-mwiz__steps" aria-label={t('Steps')}>
        {steps.map(([n, l]) => <li key={n} aria-current={step === n ? 'step' : undefined} data-done={step > n || undefined}><span aria-hidden>{step > n ? <Check size={12} /> : n}</span>{t(l)}</li>)}
      </ol>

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
            ['photos', Images, 'Photos and videos', 'Your real build, filmed or photographed. No 3D file needed.'], ['sample', Play, 'Try a sample', 'Start from a ready-made model to see how it works.']] as const).filter(([k]) => k !== 'sample' || samples.length > 0).map(([k, Icon, name, desc]) => {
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
            <p className="lf-caption">{t('Only your own works are listed. A private work stays private: the video isn’t shared unless you choose to.')}</p>
          </section>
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
                  <IconButton variant="ghost" size="sm" icon={<X size={14} />} aria-label={t('Remove {name}', { name: model.name })} onClick={() => setModel(null)} /></li>
              </ul>
            )}
            {modelError && <p className="lf-field-error" role="alert">{t(modelError)}</p>}
            <p className="lf-caption">{t('The file stays private to you. It isn’t added to your works, and we read it after you create the project.')}</p>
          </section>
        )}
        {source === 'photos' && (
          <section className="lf-panel lf-stack" aria-labelledby="mv2-files">
            <b id="mv2-files">{t('Add photos and videos')}</b>
            <label className="lf-mwiz__drop">
              <Upload size={18} aria-hidden /><span>{t('Choose files')}</span>
              <input type="file" multiple accept={`image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,${AUDIO_ACCEPT}`} className="lf-visually-hidden" onChange={(e) => { addFiles(e.currentTarget.files); e.currentTarget.value = ''; }} />
            </label>
            <span className="lf-caption">{t('JPEG, PNG, WebP or GIF photos up to 20 MB, MP4 or WebM videos up to 100 MB. Up to {n} files.', { n: PHOTOS_MAX })}</span>
            <span className="lf-caption">{t('You can add music too. The first music file plays under the video.')} {t(AUDIO_NOTE, { mb: AUDIO_MAX_MB, n: AUDIO_PER_PROJECT })}</span>
            {files.length > 0 && (
              <ul className="lf-mwiz__files" aria-label={t('Chosen files')}>
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`}><span className="lf-clamp1">{f.name}</span><span className="lf-caption">{mb(f.size)}</span>
                    <IconButton variant="ghost" size="sm" icon={<X size={14} />} aria-label={t('Remove {name}', { name: f.name })} onClick={() => setFiles((all) => all.filter((_, j) => j !== i))} /></li>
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
        <div className="lf-mwiz__bar"><span /><Button variant="primary" trailingIcon={<ArrowRight size={16} />} disabled={!ready1} onClick={() => goStep(2)}>{t('Continue')}</Button></div>
      </>}

      {step === 2 && <>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('What is the video for?')}</h1>
          <p className="lf-muted">{t('This picks a starting template. You can change everything afterwards.')}</p>
        </div>
        <div className="lf-mwiz__purposes" role="radiogroup" aria-label={t('What is the video for?')}>
          {PURPOSES.map((k) => (
            <label key={k} className="lf-mwiz__purpose" data-on={purpose === k || undefined}>
              <input type="radio" name="mv2-purpose" className="lf-visually-hidden" value={k} checked={purpose === k} onChange={() => setPurpose(k)} />
              <span className="lf-mwiz__art" data-bg={PURPOSE[k][2]}>{cover ? <img src={cover} alt="" /> : <Box size={20} aria-hidden />}</span>
              <b>{t(PURPOSE[k][0])}</b><span className="lf-caption">{t(PURPOSE[k][1])}</span>
            </label>
          ))}
        </div>
        <section className="lf-panel lf-row" style={{ alignItems: 'flex-start' }}>
          <Info size={18} aria-hidden />
          <div className="lf-stack" style={{ gap: 2 }}><b>{t('Instructions videos use your title and cover image')}</b><span className="lf-caption">{t('Showing pages of a PDF comes later. For now the template uses the details and cover you already added.')}</span></div>
        </section>
        <div className="lf-mwiz__bar"><Button onClick={() => goStep(1)}>{t('Back')}</Button><Button variant="primary" trailingIcon={<ArrowRight size={16} />} onClick={() => goStep(3)}>{t('Continue')}</Button></div>
      </>}

      {step === 3 && <>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('Name it and pick an aspect ratio')}</h1>
          <p className="lf-muted">{t('You can change the aspect ratio any time.')}</p>
        </div>
        <div className="lf-mwiz__setup">
          <div className="lf-stack" style={{ gap: 20 }}>
            <Field label={t('Project name')}><Input value={title} maxLength={TITLE_MAX} onChange={(e) => { touched.current = true; setTitle(e.currentTarget.value); }} /></Field>
            <fieldset className="lf-mwiz__set"><legend>{t('Aspect ratio')}</legend>
              <div className="lf-mwiz__aspects">
                {SHOWN_ASPECTS.filter((a) => (PROJECT_ASPECTS as readonly string[]).includes(a)).map((a) => (
                  <label key={a} className="lf-mwiz__aspect" data-on={aspect === a || undefined}>
                    <input type="radio" name="mv2-aspect" className="lf-visually-hidden" value={a} checked={aspect === a} onChange={() => setAspect(a)} />
                    <b>{a}</b><span className="lf-caption">{t(ASPECT_USE[a])}</span>
                  </label>
                ))}
              </div>
              {only720 && <p className="lf-caption" data-testid="wizard-max-quality">{t(DEVICE_720P_NOTE)}</p>}
            </fieldset>
            <fieldset className="lf-mwiz__set"><legend>{t('Length')}</legend>
              <div className="lf-row" role="radiogroup" aria-label={t('Length')}>
                {PROJECT_DURATIONS.map((s) => (
                  <label key={s} className="lf-mwiz__len" data-on={duration === s || undefined}>
                    <input type="radio" name="mv2-length" className="lf-visually-hidden" value={s} checked={duration === s} onChange={() => setDuration(s)} />{t('{n} s', { n: s })}
                  </label>
                ))}
              </div>
            </fieldset>
            <LogoPick file={logo} onChange={setLogo} />
            <BrandPick brands={brands} value={brandId} onChange={setBrandId} logoPicked={!!logo} />
            <div className="lf-stack" style={{ gap: 8 }}>
              <b>{t('Template')}</b>
              <div className="lf-mwiz__tpl">
                <span className="lf-mwiz__thumb">{cover ? <img src={cover} alt="" /> : <Box size={18} aria-hidden />}</span>
                <span className="lf-stack" style={{ gap: 2 }}><b>{t(director?.name ?? TEMPLATES[purpose].name)}</b><span className="lf-caption">{t(PURPOSE[purpose][0])} · {t('about {n} s', { n: duration })}</span></span>
                <Button size="sm" variant="ghost" onClick={() => goStep(2)}>{t('Change')}</Button>
              </div>
            </div>
          </div>
          <div className="lf-stack lf-mwiz__preview" aria-label={t('Preview')}>
            <b>{t('Preview')}</b>
            <div className="lf-mwiz__stage"><span className="lf-mwiz__frame" style={{ aspectRatio: aspect.replace(':', ' / ') }}>
              {cover ? <img src={cover} alt="" /> : <Box size={24} aria-hidden />}<span className="lf-mwiz__caption">{sourceName}</span>
            </span></div>
          </div>
        </div>
        {error && <p className="lf-field-error" role="alert">{error}</p>}
        <div className="lf-mwiz__bar">
          <span className="lf-row"><Button onClick={() => goStep(2)}>{t('Back')}</Button><span className="lf-caption">{t('Next you’ll check the files')}</span></span>
          <Button variant="primary" leadingIcon={<Plus size={16} />} loading={busy} disabled={!title.trim()} onClick={create}>{t('Create project')}</Button>
        </div>
      </>}
    </div>
  );
}
