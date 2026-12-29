// 실패한 자료만 바꿔 다시 하기 (PRD R14): 얼린 스냅샷은 그대로 두고, 쓸 수 없는 파일의 자리에만 지금 프로젝트의 같은 자리에 있는 파일을 넣는다.
// 자리 = 장면의 사진 목록 · 배경 사진 · 클립 · 관람 포인트 · 브랜드 로고. 글 · 길이 · 순서 · 설정은 얼린 것 그대로다. 순수 — 서버(retryProjectExport)와 그리는 탭(어느 파일인지 적기)이 같이 쓴다
import { forgetAsset } from './media-clip';
import { setPhotoEdit } from './photo-edit';
import type { AssetKind, ProjectSnapshot } from './schema';

/** 불러오지 못한 파일을 실패 사유에 적는다 — 사람에게 보이지 않고 Try again이 읽는다 */
export const tagFailedAsset = (message: string, assetId: string) => `${message} [asset:${assetId}]`;
export const failedAssetOf = (reason: string | null | undefined): string | null => /\[asset:([0-9a-f-]{36})\]/i.exec(reason ?? '')?.[1] ?? null;

/** 스냅샷이 쓰는 파일 id (장면 · 배경 사진 · 클립) */
export const usedFileIds = (s: ProjectSnapshot): Set<string> => new Set([
  ...s.scenes.flatMap((sc) => [...sc.assetRefs, ...(sc.environment.backgroundImage ? [sc.environment.backgroundImage.assetId] : [])]),
  ...s.tracks.flatMap((t) => t.clips.map((c) => c.assetId).filter((a): a is string => !!a)),
]);

/**
 * broken = 쓸 수 없는 파일 id, usable = 지금 프로젝트의 파일 중 쓸 수 있는 것 (id → 종류).
 * 자리에 새 파일이 없으면 그대로 둔다 — 내보내기 확인이 "파일이 없다"고 알린다
 */
export function swapFailedFiles(frozen: ProjectSnapshot, current: ProjectSnapshot, broken: ReadonlySet<string>, usable: ReadonlyMap<string, AssetKind>): ProjectSnapshot {
  if (!broken.size) return frozen;
  const kindOf = new Map(frozen.assets.map((a) => [a.id, a.kind]));
  const map = new Map<string, string>(); // 옛 파일 → 처음 찾은 새 파일 (지금 프로젝트에 같은 자리가 없는 곳에 쓴다)
  const fits = (old: string, next: string | null | undefined): next is string => !!next && next !== old && !broken.has(next) && usable.get(next) === kindOf.get(old);
  const take = (old: string, next: string | null | undefined): string | null => {
    if (!fits(old, next)) return null;
    if (!map.has(old)) map.set(old, next);
    return next;
  };
  const curScenes = new Map(current.scenes.map((sc) => [sc.id, sc]));
  const curClips = new Map(current.tracks.flatMap((t) => t.clips).map((c) => [c.id, c]));

  // 같은 자리를 먼저 모두 본다 (map을 채운다)
  const scenePicks = new Map<string, (string | null)[]>();
  for (const sc of frozen.scenes) {
    const cur = curScenes.get(sc.id); if (!cur) continue;
    const had = new Set(sc.assetRefs);
    const fresh = cur.assetRefs.filter((id) => !had.has(id) && !broken.has(id)); // 그 장면에 새로 들어온 파일
    scenePicks.set(sc.id, sc.assetRefs.map((old, i) => {
      if (!broken.has(old)) return null;
      const at = cur.assetRefs[i];
      // 같은 순번이 새 파일이면 그것, 아니면(앞의 것을 지워 당겨졌다) 새로 들어온 것 차례로
      const next = at && fresh.includes(at) ? at : fresh[0];
      const got = take(old, next);
      if (got) fresh.splice(fresh.indexOf(got), 1);
      return got;
    }));
  }
  const bgPicks = new Map(frozen.scenes.flatMap((sc) => {
    const old = sc.environment.backgroundImage?.assetId;
    const got = old && broken.has(old) ? take(old, curScenes.get(sc.id)?.environment.backgroundImage?.assetId) : null;
    return got ? [[sc.id, got] as const] : [];
  }));
  const clipPicks = new Map(frozen.tracks.flatMap((t) => t.clips).flatMap((c) => {
    const got = c.assetId && broken.has(c.assetId) ? take(c.assetId, curClips.get(c.id)?.assetId) : null;
    return got ? [[c.id, got] as const] : [];
  }));
  const oldLogo = frozen.brand?.logoAssetId;
  const logo = oldLogo && broken.has(oldLogo) ? take(oldLogo, current.brand?.logoAssetId) : null;
  const curPoints = new Map((current.viewpoints ?? []).map((p) => [p.id, p]));
  for (const p of frozen.viewpoints ?? []) {
    const now = curPoints.get(p.id)?.source;
    if (p.source.kind === 'photo' && now?.kind === 'photo' && broken.has(p.source.fileId)) take(p.source.fileId, now.fileId);
  }
  // 음악은 지우고 다시 넣으면 클립 id가 바뀔 수 있다: 못 쓰는 음원도 새로 들어온 음원도 하나뿐이면 그것
  const had = usedFileIds(frozen);
  const lost = [...broken].filter((id) => had.has(id) && kindOf.get(id) === 'audio' && !map.has(id));
  const added = [...usedFileIds(current)].filter((id) => !had.has(id) && usable.get(id) === 'audio');
  if (lost.length === 1 && added.length === 1) take(lost[0]!, added[0]);
  if (!map.size) return frozen;

  const pick = (old: string, own?: string | null) => (broken.has(old) ? own ?? map.get(old) ?? old : old);
  let next: ProjectSnapshot = {
    ...frozen,
    scenes: frozen.scenes.map((sc) => {
      const bg = sc.environment.backgroundImage;
      return {
        ...sc, assetRefs: sc.assetRefs.map((id, i) => pick(id, scenePicks.get(sc.id)?.[i])),
        environment: bg ? { ...sc.environment, backgroundImage: { ...bg, assetId: pick(bg.assetId, bgPicks.get(sc.id)) } } : sc.environment,
      };
    }),
    tracks: frozen.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.assetId ? { ...c, assetId: pick(c.assetId, clipPicks.get(c.id)) } : c)) })),
    ...(frozen.brand && oldLogo ? { brand: { ...frozen.brand, logoAssetId: pick(oldLogo, logo) } } : {}),
    ...(frozen.viewpoints ? { viewpoints: frozen.viewpoints.map((p) => (p.source.kind === 'photo' ? { ...p, source: { ...p.source, fileId: pick(p.source.fileId) } } : p)) } : {}),
  };
  // 새 파일을 자산 목록에 넣고 (사진 편집 설정은 새 파일의 것), 안 쓰게 된 옛 파일은 뺀다
  const now = usedFileIds(next);
  const have = new Set(next.assets.map((a) => a.id));
  for (const ref of current.assets) {
    if (!now.has(ref.id) || have.has(ref.id)) continue;
    next = setPhotoEdit({ ...next, assets: [...next.assets, ref] }, ref.id, current.photoEdits?.[ref.id] ?? { crop: undefined, brightness: undefined });
  }
  for (const old of map.keys()) next = forgetAsset(next, old);
  return next;
}
