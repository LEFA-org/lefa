// Studio "시작하기" (처음 보는 사람이 무엇부터 할지): 다섯 단계의 진행은 실제 데이터로 계산한다 — 사람이 체크하지 않는다.
// 저장하는 것은 안내를 닫았는지(users.dismissed_hints)뿐이다. 예시 프로젝트(태그 sample)는 진행에 세지 않는다.
import { sql } from 'drizzle-orm';
import { db } from './db';
import { studioWork } from './visibility';

export const SAMPLE_TAG = 'sample';
export const GS_STEPS = ['project', 'photos', 'model', 'story', 'publish'] as const;
export type GsStep = (typeof GS_STEPS)[number];

export type GettingStarted = {
  steps: { key: GsStep; done: boolean; skipped: boolean }[];
  done: number; total: number;
  /** 카드를 보일지: 다 끝나지 않았고 접지 않았을 때 */
  show: boolean; complete: boolean;
  /** 아직 공개한 프로젝트가 없다 — 대시보드의 숫자 카드를 접는다 */
  newbie: boolean;
  tourSeen: boolean;
  /** 사진 · 모델 · 공개 단계가 열 프로젝트 (가장 최근 것, 예시 제외) */
  projectId: string | null;
  sampleId: string | null;
};

export function gettingStartedFrom(r: { project: boolean; photos: boolean; model: boolean; story: boolean; publish: boolean; project_id: string | null; sample_id: string | null; hints: string[] | null }): GettingStarted {
  const hints = r.hints ?? [];
  const skipModel = hints.includes('gs_skip_model') && !r.model;
  const flags: Record<GsStep, boolean> = { project: r.project, photos: r.photos, model: r.model || skipModel, story: r.story, publish: r.publish };
  const steps = GS_STEPS.map((key) => ({ key, done: flags[key], skipped: key === 'model' && skipModel }));
  const done = steps.filter((s) => s.done).length;
  const complete = done === steps.length;
  return { steps, done, total: steps.length, complete, show: !complete && !hints.includes('gs_hide'), newbie: !r.publish, tourSeen: hints.includes('studio_tour'), projectId: r.project_id, sampleId: r.sample_id };
}

export async function gettingStarted(userId: string): Promise<GettingStarted> {
  const [r] = await db.execute(sql`
    with mine as (select id, status, created_at from projects where owner_id = ${userId} and status <> 'archived' and not (${SAMPLE_TAG} = any(tags)) and ${studioWork('projects')})
    select
      exists (select 1 from mine) as project,
      exists (select 1 from project_media pm join mine on mine.id = pm.project_id) as photos,
      exists (select 1 from revisions rv join mine on mine.id = rv.project_id where rv.status = 'ready') as model,
      exists (select 1 from posts po where po.author_id = ${userId} and po.hidden_at is null) as story,
      exists (select 1 from mine where status = 'published') as publish,
      (select id from mine order by created_at desc limit 1) as project_id,
      (select id from projects where owner_id = ${userId} and ${SAMPLE_TAG} = any(tags) order by created_at desc limit 1) as sample_id,
      (select dismissed_hints from users where id = ${userId}) as hints`) as unknown as Parameters<typeof gettingStartedFrom>[0][];
  return gettingStartedFrom(r!);
}
