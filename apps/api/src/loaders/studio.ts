import { requireViewer } from '@api/lib/auth';
import { gettingStarted } from '@api/lib/getting-started';
import { restore } from '@api/lib/hints';
import type { LoadArgs } from '@api/wire';
import { continueWorking, currentConversion, feedback, firstWork, sampleWorks, studioStats } from '@api/lib/queries/studio';

export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio');
  if (sp.start === '1') await restore(v.id, 'gs_hide'); // 사이드바의 "시작하기"로 들어오면 접어 둔 카드를 다시 연다
  const [s, work, conversion, todo, gs] = await Promise.all([studioStats(v.id), continueWorking(v.id), currentConversion(v.id), feedback(v.id), gettingStarted(v.id)]);
  // 첫 작품 안내 (D1 · S01)는 공개한 작품이 없을 때만 — 그때만 첫 작품 · 공개 작품 예시를 읽는다
  const welcome = gs.show && gs.newbie;
  const [first, samples] = welcome ? await Promise.all([firstWork(gs.projectId), sampleWorks(v.id)]) : [null, []];
  return { gs, first, samples, displayName: v.displayName, s, work, conversion, recent: todo.filter((f) => f.status !== 'resolved').slice(0, 3), review: todo.filter((f) => f.status === 'needs_review').length };
}
