// 조립 모드 (10-05): /projects/:id/build?v=&step= — 한 단계씩 크게. 진행은 단계를 넘길 때마다 저장한다 (10-02)
import { getViewer } from '@api/lib/auth';
import { buildFor } from '@api/lib/queries/build';
import { instructionGuide, pdfUrl } from '@api/lib/guide/pdfs';
import { bom, projectById } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';
import { MIN_STEPS } from '@api/loaders/project';
import { notFound, redirect } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const viewer = await getViewer();
  const viewerId = viewer?.id ?? null;
  const p = await projectById(viewerId, params.id!);
  if (!p) notFound();
  const sel = sp.v ? p.revisions.find((r) => String(r.number) === sp.v && r.status === 'ready') ?? p.current : p.current;
  const access = sel ? await revisionAccess(viewerId, sel.id) : null;
  const parts = sel && access?.canParts ? await bom(sel.id) : null;
  const steps = parts?.steps ?? [];
  // 단계가 없으면 조립 모드로 할 것이 없다 → Instructions 탭 (PDF만 있는 프로젝트도)
  if (!sel || steps.length < MIN_STEPS) redirect(`/projects/${p.id}?tab=instructions`);
  const [build, instructions] = await Promise.all([buildFor(viewerId, p.id, sel.id), instructionGuide(viewerId, p, sel, p.current?.number ?? null)]); // 이 버전의 PDF만 (10-06) — 쪽 보기는 내려받기 없이 연다
  const has3d = !!(sel.status === 'ready' && sel.capabilities?.view3d && access?.canView);
  const saved = build.progress.find((x) => x.revisionId === sel.id)?.step ?? null;
  // ?step= 이 있으면 그 단계, 없으면 저장한 단계(이어서), 그것도 없으면 처음
  const want = Number(sp.step) || saved || 1;
  const step = Math.min(Math.max(1, Math.trunc(want)), steps.length);
  return {
    p: { id: p.id, title: p.title, owner: p.owner.displayName, isOwner: p.isOwner, edges: p.showcase.edges },
    sel: { id: sel.id, number: sel.number, isCurrent: sel.isCurrent }, has3d, steps, images: build.images, pdf: instructions.match ? { url: pdfUrl(p.id, sel.number), name: instructions.match.name } : null,
    viewerId, saved, step, otherVersions: p.revisions.filter((r) => r.status === 'ready' && r.id !== sel.id).length,
  };
}
