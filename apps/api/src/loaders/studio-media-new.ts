import { requireViewer } from '@api/lib/auth';
import { activeJob, getJob, mediaWorks, sampleWorks, usageFor } from '@api/lib/media-jobs';
import { wizardWorks } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import type { LoadArgs } from '@api/wire';

// New media: ?work= 없으면 작품 고르기 (MED12), 있으면 이미지 · 회전 영상 편집 (MED13 · MED14 · MEDM02).
// ?from=<작업 id>: 그 작업의 설정으로 시작 (Try again · Make another · Edit settings)
// Media Lab v2가 켜져 있으면 ?work= 없이 열 때 새 프로젝트 3단계(Source → Purpose → Setup, D4 MLS02). ?work=는 그대로 이미지 · 영상 편집 (?mp=<프로젝트>면 그 프로젝트에 붙인다)
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/media/new');
  if (!sp.work && mediaV2On()) {
    const [works, samples] = await Promise.all([wizardWorks(v.id), sampleWorks()]);
    return { mode: 'wizard' as const, wizard: { works, samples: samples.map((s) => ({ id: s.id, title: s.title, cover: s.cover, parts: s.parts })) }, works: [], work: null, usage: null, active: null, from: null, creator: v.displayName };
  }
  if (!sp.work) return { mode: 'pick' as const, wizard: null, works: await mediaWorks(v.id), work: null, usage: null, active: null, from: null, creator: v.displayName };
  const [[work], from] = await Promise.all([mediaWorks(v.id, sp.work), sp.from ? getJob(v.id, sp.from) : null]);
  return {
    mode: 'edit' as const, wizard: null, works: [], work: work ?? null, usage: await usageFor(v.id), active: await activeJob(v.id), creator: v.displayName,
    from: from && from.work?.id === sp.work ? { aspect: from.aspect, format: from.format, kind: from.kind, ...from.settings } : null,
  };
}
