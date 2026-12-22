import { useEffect, useReducer } from 'react';
import { useLocation } from 'react-router';
import { dismissHint } from '@/actions/settings';
import { SpotlightTour, type TourSide, type TourStep } from '@/components/SpotlightTour';
import { useT } from '@/lib/i18n';
import { setTutorialStep, tutorialStep } from '@/lib/tutorial-state';

/**
 * Studio 튜토리얼: 작품 하나를 만들어 사진을 올리고, 공개하고, 게시물을 쓰는 한 가지 일을 실제 화면에서 따라 한다.
 * - 데이터는 대신 만들지 않는다. 단계마다 실제 화면의 실제 칸을 비추고, 사용자가 그 일을 하면(주소 · 화면이 바뀜) 저절로 다음으로 간다
 * - 막히지 않게 모든 단계에 "다음"(건너뛰기)과 "그만두기"가 있다. 비추는 칸이 화면에 없으면 가운데 카드로 안내만 한다
 * - 진행 위치는 sessionStorage(lib/tutorial-state)에 두어 새로고침 · 다른 화면에 다녀와도 이어진다. 끝까지 가도, 그만둬도 "봤다"(studio_tour)를 남겨 저절로는 다시 안 열린다
 * - 휴대폰에서는 사이드바가 서랍이라 첫 단계(만들기 단추)에서만 열고 나머지에서는 닫는다 (onStep)
 */
type Where = { path: string; search: URLSearchParams };
const newWork = (w: Where) => w.path === '/studio/projects/new';
const inWork = (w: Where) => /^\/studio\/projects\/[^/]+$/.test(w.path) && !newWork(w);
const saw = (sel: string) => !!document.querySelector(sel);

type Step = { key: string; target: string; side?: TourSide; sidebar?: boolean; done: (w: Where) => boolean };
// 대상 선택자는 "아직 그 탭이 안 열렸으면 탭 → 열렸으면 그 안의 칸" 순서로 쓴다 (문서에서 먼저 나오는 것이 비춰진다)
export const TUTORIAL_STEPS: readonly Step[] = [
  { key: 'create', target: '.lf-studio__create', side: 'right', sidebar: true, done: (w) => newWork(w) || inWork(w) },
  { key: 'form', target: '[data-tutorial="new-work"]', done: (w) => inWork(w) },
  { key: 'photos', target: '#se-tab-photos[aria-selected="false"], [data-tutorial="add-photos"]', done: () => saw('.lf-sc__rows .lf-sc__row, .lf-sc__bridge') },
  { key: 'publish', target: '#se-tab-publish[aria-selected="false"], .lf-se__publishbar', done: () => saw('.lf-se[data-status="published"]') },
  { key: 'log', target: '#se-tab-feed[aria-selected="false"], [data-tutorial="write-log"]', done: (w) => w.path === '/studio/posts/new' },
  { key: 'post', target: '[data-tutorial="post-text"]', done: (w) => w.path === '/studio/posts' && w.search.has('saved') },
];

export function StudioTour({ open, onClose, onStep }: { open: boolean; onClose: () => void; onStep: (sidebar: boolean) => void }) {
  const t = useT(); const loc = useLocation();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const total = TUTORIAL_STEPS.length;
  const at = Math.min(tutorialStep() ?? 0, total - 1);
  const go = (n: number) => { setTutorialStep(n); bump(); };
  const finish = () => { void dismissHint('studio_tour'); setTutorialStep(null); onClose(); };

  // 사용자가 그 일을 했는지 본다: 주소 · 화면이 바뀌면 다음 단계로 (앞서 한 일이 있으면 그만큼 건너뛴다). 마지막 일까지 했으면 끝낸다.
  // 주소가 바뀐 순간은 라우터의 주소로 본다 (글을 저장하고 오면 ?saved=가 토스트를 띄운 뒤 곧바로 지워져 주기 점검으로는 놓친다). 화면 안의 변화(사진이 올라감 · 공개됨)는 0.3초마다 본다
  const check = (w: Where) => {
    const from = Math.min(tutorialStep() ?? 0, total - 1); let n = from;
    while (n < total && TUTORIAL_STEPS[n]!.done(w)) n++;
    if (n >= total) finish(); else if (n !== from) go(n);
  };
  useEffect(() => { if (open) check({ path: loc.pathname, search: new URLSearchParams(loc.search) }); }, [open, loc.pathname, loc.search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => check({ path: location.pathname, search: new URLSearchParams(location.search) }), 300);
    return () => clearInterval(id);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy: Record<string, { title: string; body: string }> = {
    create: { title: t('Make a new work'), body: t('Open Create and choose New work.') },
    form: { title: t('Name your work'), body: t('Type a title, pick a category, then press Create work.') },
    photos: { title: t('Add photos or a 3D model'), body: t('Upload a photo in the Photos tab. For a 3D model, use the 3D model tab. One photo or a model is enough to publish.') },
    publish: { title: t('Publish it'), body: t('Open the Publish tab, check the list and publish. It stays a draft until you do.') },
    log: { title: t('Write about the build'), body: t('Open Log & posts and press Write a build log entry.') },
    post: { title: t('Write your post'), body: t('Write a few lines and press Publish. That’s all it takes.') },
  };
  const steps: TourStep[] = TUTORIAL_STEPS.map((s) => ({ target: s.target, side: s.side, title: copy[s.key]!.title, body: copy[s.key]!.body, before: () => onStep(!!s.sidebar) }));

  return <SpotlightTour open={open} steps={steps} at={at} onAt={go} interactive tone="flow" label={t('Studio tutorial')} count={{ offset: 0, total }} skipLabel={t('Stop tutorial')} onClose={finish} />;
}
