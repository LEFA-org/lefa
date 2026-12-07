import { requireViewer } from '@api/lib/auth';
import { modelVersions, previewModelSwitch } from '@api/lib/media-model-versions';
import { getProject } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 모델 버전 바꾸기 (ML-119): 연결한 작품의 준비된 버전 목록과, 고른 버전(?to=)으로 바꾸면 무엇이 빠지고 무엇을 다시 봐야 하는지. 아무것도 바꾸지 않는다.
// 주인만. 샘플 · Media Lab에서 올린 모델 · 모델이 없는 프로젝트는 이 화면이 없다 (404). 꺼져 있으면 404
export async function load({ params, sp }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/model`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  const versions = await modelVersions(v.id, project!.id);
  if (!versions || (!versions.eligible && (versions.reason === 'sample' || versions.reason === 'upload' || versions.reason === 'no-model'))) notFound();
  const choices = versions!.eligible ? versions!.versions.filter((x) => !x.pinned) : [];
  // 고른 것이 없으면 가장 새 버전
  const to = choices.find((x) => x.revisionId === sp.to)?.revisionId ?? choices[0]?.revisionId ?? null;
  const preview = to ? await previewModelSwitch(v.id, project!.id, to) : null;
  return { project: project!, versions: versions!, to, preview };
}
