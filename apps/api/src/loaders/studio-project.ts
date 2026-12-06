import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { projectById } from '@api/lib/queries/project';
import { mediaChanges } from '@api/lib/published-media';
import { projectEditExtras, projectPhotos, versionsFor } from '@api/lib/queries/studio';
import { partsEditor, versionState } from '@api/lib/queries/part-checks';
import { marketSource } from '@api/lib/parts/market';
import { sourcesFor } from '@api/lib/queries/imports';
import { ownerLinks } from '@api/lib/external-links';
import { projectRefusedSync } from '@api/lib/refused-syncs';
import { showWorkTour } from '@api/lib/hints';
import type { LoadArgs } from '@api/wire';

export async function load({ params, sp }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/projects/${id}`);
  const p = await projectById(v.id, id);
  if (!p || !p.isOwner) notFound();
  const [own, extras, versions, changes, links] = await Promise.all([projectPhotos(p.id), projectEditExtras(p.id), versionsFor(v.id, p.id), mediaChanges(p.id), sourcesFor(p.id)]);
  const externalLinks = await ownerLinks(p.id); // 판매 · 받기 링크 (S1 · components/studio/ExternalLinks)
  // Parts 탭 (D3 · PT01 ~ PT06): 부품 확인 · 어림값 · 버전 상태. prices: 시세가 연결돼 있는지 (아니면 어림값 대신 그렇다고 말한다)
  // refusedSync: Litor가 오래된 base로 보내 거절된 마지막 Sync ("Someone was ahead", lib/refused-syncs) — 주인이 보낸 것만
  const [parts, partsVersion, refusedSync] = await Promise.all([partsEditor(v.id, p.id, p.current?.id ?? null), versionState(p.id, p.current?.id ?? null), projectRefusedSync(v.id, p.id)]);
  const prices = marketSource() !== null;
  const tour = await showWorkTour(v.id); // 처음 한 번 저절로 열리는 둘러보기
  return { p, own, links, created: !!sp.created, ...extras, changes, versions: versions?.versions ?? [], externalLinks, parts, partsVersion, refusedSync, prices, tour, viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
