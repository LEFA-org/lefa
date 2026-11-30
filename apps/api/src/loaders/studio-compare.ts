import { requireViewer } from '@api/lib/auth';
import { compareVersions } from '@api/lib/compare';
import { projectById } from '@api/lib/queries/project';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Studio › 프로젝트 › 버전 › 비교 (04-08, Figma S05 compare): 주인만. ?a=&b= 버전 번호 (기본: 지금 버전과 가장 새 변환본)
export async function load({ params, sp }: LoadArgs) {
  const v = await requireViewer(`/studio/projects/${params.id}/versions/compare`);
  const p = await projectById(v.id, params.id!);
  if (!p || !p.isOwner) notFound();
  const ready = p.revisions.filter((r) => r.status === 'ready').map((r) => r.number).sort((x, y) => y - x);
  const b = Number(sp.b) || ready[0] || 0;
  const cur = p.current?.number;
  const a = Number(sp.a) || (cur && cur !== b ? cur : ready.find((n) => n !== b)) || 0;
  const versions = p.revisions.filter((r) => r.status === 'ready').map((r) => ({ number: r.number, label: r.label, isCurrent: r.isCurrent }));
  if (!a || !b || a === b) return { p: { id: p.id, title: p.title }, versions, a, b, result: null, error: ready.length < 2 ? 'Upload a second version to compare.' : 'Pick two different versions.' };
  const result = await compareVersions(p.id, a, b);
  return { p: { id: p.id, title: p.title }, versions, a, b, result: 'error' in result ? null : result, error: 'error' in result ? result.error : null };
}
