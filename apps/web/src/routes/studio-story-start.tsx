// 스토리 시작 흐름 (시안 9-*), /studio/projects/:id/story/start. 화면 전체. 작품 주인만, CREATOR_SPACE_ENABLED가 꺼져 있으면 404.
// 질문 3개를 한 화면에 하나씩 → '스토리 만들기'가 저장본을 만든다(게시 아님) → 방문자 모습 → 게시(기존 게시 확인) 또는 더 다듬기(스토리 편집)
import { ArrowLeft, Check, Eye, Globe, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLoaderData, type ShouldRevalidateFunctionArgs } from 'react-router';
import { Alert, Button, Checkbox, IconButton, Textarea, useToast } from 'ultima-ds';
import { saveStory, uploadStoryPhoto } from '@/actions/stories';
import { LinkButton } from '@/components/LinkButton';
import { PhotoStrip } from '@/components/story/start/PhotoStrip';
import { PointBoard } from '@/components/story/start/PointBoard';
import { QUESTIONS } from '@/components/story/start/StoryInvite';
import { StoryView } from '@/components/story/StoryView';
import { useUnsavedGuard } from '@/components/studio/UnsavedGuard';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-story-start';
import type { StoryFiles } from '@api/lib/story';
import { STORY_ENTRY_PHOTOS, STORY_LIMITS, STORY_TYPE_LABEL, visibleStory, type StoryPoint } from '@api/lib/story-config';
import { buildStory, type StartAnswers, type StartIds } from '@api/lib/story-start-config';
import '@/styles/story-start.css';

export const clientLoader = apiClientLoader<typeof load>('studio-story-start');
export { HydrateFallback } from '@/components/PageLoading';
export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
export const meta = () => studioTitle('Write the story');
// 저장한 뒤에 다시 읽으면 '이미 스토리가 있다'로 넘어가 버린다 — 같은 주소에서는 다시 읽지 않는다
export function shouldRevalidate({ currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname === nextUrl.pathname ? false : defaultShouldRevalidate;
}

const STARTERS = ['When I was little, I saw …', 'I wanted to try this technique …', 'I made it as a gift for …'] as const;
/** 질문마다: 만들어지는 블록 · 설명 · 답이 무엇이 되는지 · 건너뛰기 칸 */
const STEPS = [
  { key: 'why', label: STORY_TYPE_LABEL.statement, sub: 'Write freely about a scene you had in mind or something you wanted to try.', becomes: 'Your answer becomes the artist’s words' },
  { key: 'tour', label: STORY_TYPE_LABEL.detail, sub: 'Pick a photo and tap the places you want people to see.', becomes: 'Your answer becomes a detail tour' },
  { key: 'making', label: STORY_TYPE_LABEL.journal, sub: 'Write about what was hard or what you changed along the way.', becomes: 'Your answer becomes the making-of' },
] as const;

export default function StoryStartRoute() {
  const d = useLoaderData<typeof clientLoader>();
  return <Wizard key={d.work.id} />;
}

function Wizard() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [step, setStep] = useState(1); // 1 ~ 3 = 질문, 4 = 결과
  const [answers, setAnswers] = useState<StartAnswers>({ why: '', points: [], how: '', photos: [], journal: [], skipped: {} });
  const [files, setFiles] = useState<StoryFiles>(d.files);
  const [photos, setPhotos] = useState(d.photos);
  const [photo, setPhoto] = useState<string | null>(d.photos[0] ?? null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<{ text: string; conflict: boolean } | null>(null);
  const version = useRef(d.version);
  const [ids] = useState<StartIds>(() => ({ why: crypto.randomUUID(), tour: crypto.randomUUID(), making: crypto.randomUUID(), entry: crypto.randomUUID() }));
  const tourTitle = t('Up close');
  const doc = buildStory(answers, ids, tourTitle);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify({ blocks: [] }));
  // 건너뛰기로 뺀 답도 아직 화면에 있다 — 나가면 사라진다
  const everything = JSON.stringify(buildStory({ ...answers, skipped: {} }, ids, tourTitle));
  const guard = useUnsavedGuard(step < 4 && everything !== JSON.stringify({ blocks: [] }) && JSON.stringify(doc) !== savedJson);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // 화면이 바뀌면 위로 올리고 새 질문을 읽어 준다
  useEffect(() => {
    if (!moved.current) { moved.current = true; return; }
    window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true });
  }, [step]);

  const set = (v: Partial<StartAnswers>) => { setAnswers((a) => ({ ...a, ...v })); setProblem(null); };
  const skip = (key: keyof StartAnswers['skipped'], on: boolean) => ({ ...answers, skipped: { ...answers.skipped, [key]: on } });
  const later = () => router.push(`/projects/${d.work.id}`);

  const upload = async (file: File): Promise<string | null> => {
    setUploading(true);
    try {
      const form = new FormData(); form.set('file', file);
      const r = await uploadStoryPhoto(d.work.id, form);
      if (!('ok' in r)) { toast({ title: t(r.error), tone: 'danger' }); return null; }
      setFiles((f) => ({ ...f, [r.file.id]: r.file })); setPhotos((p) => [...p, r.file.id]);
      return r.file.id;
    } catch { toast({ title: t('Could not save'), tone: 'danger' }); return null; }
    finally { setUploading(false); }
  };

  async function make(next: StartAnswers) {
    const story = buildStory(next, ids, tourTitle);
    // 답이 하나도 없으면 아무것도 만들지 않는다 (이미 저장했던 것을 모두 비운 때만 빈 저장)
    if (!story.blocks.length && savedJson === JSON.stringify({ blocks: [] })) {
      guard.markSaving();
      toast({ title: t('Nothing was answered, so no story was made.'), tone: 'info' });
      later(); return;
    }
    setBusy(true); setProblem(null);
    try {
      const r = await saveStory(d.work.id, story, version.current);
      if (!('ok' in r)) { setProblem({ text: r.error, conflict: r.code === 'CONFLICT' }); return; }
      version.current = r.version; setSavedJson(JSON.stringify(story));
      if (!story.blocks.length) { guard.markSaving(); later(); return; }
      setStep(4);
    } catch { setProblem({ text: 'Could not save', conflict: false }); }
    finally { setBusy(false); }
  }
  const forward = (skipped: boolean) => {
    const next = skip(STEPS[step - 1]!.key, skipped);
    setAnswers(next);
    if (step < 3) setStep(step + 1); else void make(next);
  };
  const back = () => { if (step > 1) setStep(step - 1); else later(); };

  const top = (
    <header className="lf-start__top">
      <IconButton variant="ghost" icon={<ArrowLeft size={20} />} aria-label={t('Back')} onClick={back} />
      <b>{t('Write the story')}</b>
      <span className="lf-start__worktitle">{d.work.title}</span>
      <span className="lf-grow" />
      {step < 4 ? <button type="button" className="lf-start__text" onClick={later}>{t('Do it later')}</button> : <span className="lf-caption" role="status">{t('Saved · not published')}</span>}
    </header>
  );
  const alert = problem && (
    <Alert tone={problem.conflict ? 'warning' : 'danger'} title={t(problem.text)}
      actions={problem.conflict ? <LinkButton href={`/studio/projects/${d.work.id}/story`} variant="secondary" size="sm">{t('Open the story editor')}</LinkButton> : undefined}>{null}</Alert>
  );

  if (step === 4) {
    const shown = visibleStory(doc).blocks;
    return (
      <div className="lf-start" data-done>
        {guard.dialog}
        {top}
        <p className="lf-start__banner"><Eye size={16} aria-hidden />{t('Visitors will see it like this. Only you can see it for now.')}</p>
        <main className="lf-start__result">
          <div className="lf-start__preview" tabIndex={0} role="region" aria-label={t('Visitor preview')} data-testid="story-start-preview">
            <div className="lf-story lf-story--preview">
              {d.work.cover && <div className="lf-story__hero"><img src={d.work.cover} alt="" /></div>}
              <p className="lf-start__ptitle">{d.work.title}</p>
              <p className="lf-start__pby"><span aria-hidden>{d.work.creator.slice(0, 1)}</span><b>{d.work.creator}</b><span className="lf-caption">{d.work.year}</span></p>
              <StoryView blocks={shown} files={files} projectId={d.work.id} preview />
            </div>
          </div>
          <div className="lf-start__done">
            <h1 ref={heading} tabIndex={-1}>{t('Your story is ready')}</h1>
            <p className="lf-muted lf-start__doneintro">{t('This is how visitors will see it. Only you can see it until you publish.')}</p>
            <div className="lf-start__actions">
              <Button variant="primary" size="lg" leadingIcon={<Globe size={16} />} onClick={() => router.push(`/studio/projects/${d.work.id}/publish`)}>{t.ctx('Publish', 'publish page')}</Button>
              <LinkButton href={`/studio/projects/${d.work.id}/story`} variant="secondary" size="lg" icon={<Pencil size={16} />}>{t('Refine more')}</LinkButton>
            </div>
            <p className="lf-caption lf-start__donehint">{t('You can reorder it or add other blocks.')}</p>
            <ul className="lf-start__check">
              {STEPS.map((s, i) => {
                const made = shown.some((b) => b.id === ids[s.key]);
                return (
                  <li key={s.key} data-empty={!made || undefined}>
                    {made ? <Check size={18} aria-label={t('In the story')} role="img" /> : <span aria-hidden>–</span>}
                    <b className="lf-grow">{t(s.label)}</b>
                    <button type="button" className="lf-start__text" aria-label={`${t(made ? 'Edit the answer' : 'Answer it')}: ${t(s.label)}`} onClick={() => setStep(i + 1)}>{t(made ? 'Edit the answer' : 'Answer it')}</button>
                  </li>
                );
              })}
            </ul>
          </div>
        </main>
      </div>
    );
  }

  const q = STEPS[step - 1]!;
  const summary = [
    answers.why.trim() ? `${answers.why.trim().slice(0, 14)}…` : '',
    answers.points.length ? t('Spots: {n}', { n: answers.points.length }) : '',
    answers.how.trim() || answers.photos.length || answers.journal.length ? t('Photos and words') : '',
  ];
  return (
    <div className="lf-start">
      {guard.dialog}
      {top}
      <main className="lf-start__cols">
        <div className="lf-start__main">
          <div className="lf-start__progress" aria-hidden>{[1, 2, 3].map((n) => <span key={n} data-on={n <= step || undefined} />)}</div>
          <p className="lf-caption">{t('Question {n} of 3', { n: step })}</p>
          <h1 ref={heading} tabIndex={-1}>{t(QUESTIONS[step - 1]!)}</h1>
          <p className="lf-muted">{t(q.sub)}</p>
          <p className="lf-start__becomes">{t(q.becomes)}</p>
          {alert}

          {step === 1 && (
            <>
              <Textarea rows={8} value={answers.why} maxLength={STORY_LIMITS.text} aria-label={t(QUESTIONS[0])} onChange={(e) => set({ why: e.target.value })} />
              <p className="lf-caption lf-start__count">{t.num(answers.why.length)} / {t.num(STORY_LIMITS.text)}</p>
              <p className="lf-caption">{t('Stuck? Pick a first line')}</p>
              <ul className="lf-start__chips">
                {STARTERS.map((s) => (
                  <li key={s}><button type="button" className="lf-start__chip" onClick={() => set({ why: `${answers.why}${answers.why && !/\s$/.test(answers.why) ? ' ' : ''}${t(s).replace(/…$/, '')}`.slice(0, STORY_LIMITS.text) })}>{t(s)}</button></li>
                ))}
              </ul>
            </>
          )}

          {step === 2 && (
            <PointBoard points={answers.points} onPoints={(points: StoryPoint[]) => set({ points })} selected={selected} onSelect={setSelected}
              photo={photo} onPhoto={setPhoto} photos={photos} files={files} upload={upload} uploading={uploading} />
          )}

          {step === 3 && (
            <>
              <Textarea rows={5} value={answers.how} maxLength={STORY_LIMITS.entryText} aria-label={t(QUESTIONS[2])} onChange={(e) => set({ how: e.target.value })} />
              <p className="lf-caption lf-start__count">{answers.how.length} / {STORY_LIMITS.entryText}</p>
              <h2>{t('Choose photos')}</h2>
              <PhotoStrip photos={photos} files={files} upload={upload} uploading={uploading} label={t('Choose photos')}
                pressed={(id) => answers.photos.includes(id)} badge={(id) => (answers.photos.includes(id) ? <Check size={14} /> : null)} name={(_, i) => t('Photo {n}', { n: i + 1 })}
                onPick={(id) => {
                  if (answers.photos.includes(id)) set({ photos: answers.photos.filter((x) => x !== id) });
                  else if (answers.photos.length < STORY_ENTRY_PHOTOS) set({ photos: [...answers.photos, id] });
                  else toast({ title: t('You can choose up to {n} photos.', { n: STORY_ENTRY_PHOTOS }), tone: 'info' });
                }}
                onUploaded={(id) => setAnswers((a) => (a.photos.length < STORY_ENTRY_PHOTOS ? { ...a, photos: [...a.photos, id] } : a))} />
              {d.journal.length > 0 && (
                <>
                  <h2>{t('Add from your build journal')}</h2>
                  <ul className="lf-start__journal">
                    {d.journal.map((j) => {
                      const on = answers.journal.some((x) => x.journalId === j.journalId);
                      // 답 한 줄의 자리를 남긴다
                      const full = !on && answers.journal.length >= STORY_LIMITS.entries - 1;
                      const title = j.title.trim() || j.text.trim().slice(0, 40) || t('Untitled entry');
                      return (
                        <li key={j.journalId}>
                          <Checkbox checked={on} disabled={full} onChange={() => set({ journal: on ? answers.journal.filter((x) => x.journalId !== j.journalId) : d.journal.filter((x) => x.journalId === j.journalId || answers.journal.some((y) => y.journalId === x.journalId)) })}
                            label={<span className="lf-start__jlabel"><span>{title}</span>{j.date && <span className="lf-caption">{t.date(`${j.date}T00:00:00Z`, { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' })}</span>}</span>} />
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </>
          )}

          <div className="lf-start__bar">
            {step > 1 && <Button variant="secondary" size="lg" disabled={busy} onClick={back}>{t('Previous')}</Button>}
            <span className="lf-grow" />
            <Button variant="ghost" size="lg" disabled={busy} onClick={() => forward(true)}>{t('Skip')}</Button>
            <Button className="lf-start__next" variant="primary" size="lg" loading={busy} disabled={uploading} onClick={() => forward(false)}>{t(step < 3 ? 'Next' : 'Make the story')}</Button>
          </div>
        </div>

        <aside className="lf-start__side" aria-labelledby="start-side">
          <h2 id="start-side">{t('The story so far')}</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.key} data-on={i + 1 === step || undefined} data-later={i + 1 > step && !summary[i] ? true : undefined}>
                <span aria-hidden>{i + 1}</span>
                <span><b>{t(s.label)}</b><span className="lf-caption">{answers.skipped[s.key] && i + 1 !== step ? t('Skipped') : summary[i] || (i + 1 > step ? t('In a later question') : t('No answer yet'))}</span></span>
              </li>
            ))}
          </ol>
          <p className="lf-caption">{t('Questions you don’t answer are left out of the story.')}</p>
        </aside>
      </main>
    </div>
  );
}
