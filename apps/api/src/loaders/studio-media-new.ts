import { requireViewer } from '@api/lib/auth';
import { showMediaTour, showStudioTour } from '@api/lib/hints';
import { activeJob, getJob, mediaWorks, sampleWorks, usageFor } from '@api/lib/media-jobs';
import { listBrands } from '@api/lib/media-brands';
import { listProjects, wizardWorks } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import type { LoadArgs } from '@api/wire';

// New media: ?work= 없으면 작품 고르기 (MED12), 있으면 이미지 · 회전 영상 편집 (MED13 · MED14 · MEDM02).
// ?from=<작업 id>: 그 작업의 설정으로 시작 (Try again · Make another · Edit settings)
// Media Lab v2가 켜져 있으면 ?work= 없이 열 때 새 프로젝트 3단계(Source → Purpose → Setup, D4 MLS02). ?work=는 그대로 이미지 · 영상 편집 (?mp=<프로젝트>면 그 프로젝트에 붙인다)
// ?source=work&work=<작품> (작품 페이지 · Work editor의 "Make a video", 켜져 있을 때): 새 프로젝트 3단계에 그 작품을 골라 둔다.
// linked: 그 작품에 이미 연결한 내 프로젝트(보관한 것 빼고, 최근 편집 순) — 새로 만들지 않고 열 수 있게
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/media/new');
  const forWork = sp.source === 'work' && typeof sp.work === 'string' ? sp.work : null;
  if ((!sp.work || forWork) && mediaV2On()) {
    const [works, samples, list, brands, tour] = await Promise.all([wizardWorks(v.id), sampleWorks(), forWork ? listProjects(v.id) : null, listBrands(v.id), showMediaTour(v.id, 'media_wizard_tour').then(async (on) => on && !(await showStudioTour(v.id)))]);
    const linked = (list?.projects ?? []).filter((p) => p.work?.id === forWork && p.status !== 'archived').slice(0, 3).map((p) => ({ id: p.id, title: p.title, updatedAt: p.updatedAt }));
    // tour: 새 프로젝트 둘러보기. 처음 온 창작자에게는 Studio 둘러보기(환영 창)가 먼저 저절로 열리니, 그것을 본 뒤(다음에 열 때)로 미룬다 — 두 둘러보기가 겹쳐 뜨지 않게
    // brands: 마지막 단계의 "Use brand" (내 브랜드 프리셋)
    return { mode: 'wizard' as const, wizard: { works, samples: samples.map((s) => ({ id: s.id, title: s.title, cover: s.cover, parts: s.parts })), linked, brands, tour }, works: [], work: null, usage: null, active: null, from: null, creator: v.displayName };
  }
  if (!sp.work) return { mode: 'pick' as const, wizard: null, works: await mediaWorks(v.id), work: null, usage: null, active: null, from: null, creator: v.displayName };
  const [[work], from] = await Promise.all([mediaWorks(v.id, sp.work), sp.from ? getJob(v.id, sp.from) : null]);
  return {
    mode: 'edit' as const, wizard: null, works: [], work: work ?? null, usage: await usageFor(v.id), active: await activeJob(v.id), creator: v.displayName,
    from: from && from.work?.id === sp.work ? { aspect: from.aspect, format: from.format, kind: from.kind, ...from.settings } : null,
  };
}
