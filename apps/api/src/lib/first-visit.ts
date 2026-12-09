// 처음 온 사람이 빈 Explore를 보지 않게 (QA P0): 피드에 글이 하나도 없을 때 대신 보여 줄 것.
// 공식 샘플 작품(핸들 samples가 공개한 3D 작품 — Gingerbread House 등)을 먼저, 그다음 공개 작품을 최대 6개까지. 샘플에는 원작자 표기(CC BY)를 붙인다.
import { sampleWorks } from './media-jobs';
import { galleryProjects, projectCardsByIds } from './queries/projects';
import type { ProjectCardData } from './view';

export const FIRST_VISIT_WORKS = 6;
export type FirstVisit = {
  /** 누르면 열 샘플 작품 (없으면 null — 화면이 그 버튼을 뺀다) */
  sample: { id: string; title: string } | null;
  /** 보여 줄 공개 작품 (샘플이 앞) — 하나도 없으면 빈 목록 */
  works: ProjectCardData[];
  /** 작품 id → 원작자 표기 (샘플만). 번역하지 않는 데이터 */
  credits: Record<string, string>;
};

export async function firstVisit(viewerId: string | null): Promise<FirstVisit> {
  const samples = await sampleWorks();
  const sampleIds = samples.slice(0, 2).map((s) => s.id);
  const [pinned, { items }] = await Promise.all([projectCardsByIds(viewerId, sampleIds), galleryProjects(viewerId, { sort: 'recommended' }, FIRST_VISIT_WORKS + sampleIds.length)]);
  const works = [...pinned, ...items.filter((p) => !sampleIds.includes(p.id))].slice(0, FIRST_VISIT_WORKS);
  const credits: Record<string, string> = {};
  for (const s of samples) if (s.credit) credits[s.id] = s.credit;
  return { sample: samples[0] ? { id: samples[0].id, title: samples[0].title } : null, works, credits };
}
