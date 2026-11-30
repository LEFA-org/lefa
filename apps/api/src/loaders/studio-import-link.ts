import { requireViewer } from '@api/lib/auth';
import { myProjectChoices } from '@api/lib/queries/imports';
import type { LoadArgs } from '@api/wire';
import { targetProject } from './studio-import-new';

// IMP-15 링크 하나 — 붙일 수 있는 내 작품 목록 (프로젝트에서 왔으면 그 작품을 먼저 고른다)
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/import/link');
  const [target, projects] = await Promise.all([targetProject(v.id, sp.project), myProjectChoices(v.id)]);
  return { target, projects: projects.map((p) => ({ id: p.id, title: p.title })) };
}
