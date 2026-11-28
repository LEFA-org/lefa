import { getViewer } from '@api/lib/auth';
import type { Status } from '@api/lib/parts/compare';
import { pinsFor } from '@api/lib/pins';
import { threads } from '@api/lib/queries/comments';
import { buildThis, inventoryPieces } from '@api/lib/queries/parts';
import { postsForProject } from '@api/lib/queries/posts';
import { bom, projectById } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export const TABS = [['overview', 'Overview'], ['gallery', 'Gallery'], ['log', 'Build log'], ['parts', 'Parts'], ['instructions', 'Instructions'], ['3d', '3D model']] as const;
export type Tab = (typeof TABS)[number][0];

export async function load({ params, sp }: LoadArgs) {
  const viewer = await getViewer();
  const viewerId = viewer?.id ?? null;
  const p = await projectById(viewerId, params.id!);
  if (!p) notFound();
  const sel = sp.v ? p.revisions.find((r) => String(r.number) === sp.v && r.status === 'ready') ?? p.current : p.current;
  const access = sel ? await revisionAccess(viewerId, sel.id) : null;
  const has3d = !!(sel && sel.status === 'ready' && sel.capabilities?.view3d && access?.canView);
  const parts = sel && access?.canParts ? await bom(sel.id) : null;
  const tabs = TABS.filter(([t]) => (t === '3d' ? has3d : t === 'instructions' ? !!parts?.steps.length && p.kind === 'buildable' : t === 'parts' ? !!sel : true));
  const tab: Tab = (tabs.find(([t]) => t === sp.tab)?.[0] ?? 'overview') as Tab;

  // 탭마다 따로 읽는 것
  const logPosts = tab === 'log' ? await postsForProject(viewerId, p.id) : null;
  let partsTab: { result: Awaited<ReturnType<typeof buildThis>>; pieces: number; status?: Record<string, { status: Status; have: number; missing: number }> } | null = null;
  if (tab === 'parts' && parts && sel) {
    const [result, pieces] = viewerId ? await Promise.all([buildThis(viewerId, sel.id), inventoryPieces(viewerId)]) : [null, 0];
    const status = result && pieces > 0 ? Object.fromEntries([...result.rows].map(([k, r]) => [k, { status: r.status, have: r.have, missing: r.missing }])) : undefined;
    partsTab = { result, pieces, status };
  }
  let threeD: { comments: Awaited<ReturnType<typeof threads>>; pins: ReturnType<typeof pinsFor> } | null = null;
  if (tab === '3d' && sel) {
    const comments = await threads(viewerId, 'project', p.id);
    threeD = { comments, pins: pinsFor(comments, sel.id) };
  }
  return { p, sel, access, has3d, parts, tabs, tab, viewerId, logPosts, partsTab, threeD, step: Number(sp.step) || 1, pin: sp.pin, pose: sp.pose, shot: sp.shot };
}
