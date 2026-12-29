// 브랜드 프리셋 (ML-105 · IA-14 · API-12): 만들기 · 고치기 · 지우기 · 목록 · 프로젝트에 붙이기. 규칙
//  - 주인만 본다. 남의 프리셋은 없는 것과 같다(NOT_FOUND). 한 사람에 BRAND_LIMITS.perUser개 (만들 때 사람마다 줄 세워 다시 센다)
//  - 내용(data)은 media-scene brand-data validateBrandData로 정리한 것만 저장한다
//  - 로고는 사진 하나: 프로젝트 파일과 같은 확인(uploadKindOf 'image' → lib/media 파일 머리 · 크기 · 위치 정보 지우기)과 같은 올리기 횟수(upload:<사람>)
//  - 로고 파일(media)은 프리셋 · 프로젝트 파일 · 작품 갤러리 어디에서도 쓰지 않게 되면 지운다 (프로젝트에 붙인 로고는 그 프로젝트가 쓰는 동안 남는다)
//  - 프로젝트에 붙이기(attach)는 로고를 그 프로젝트의 파일로 더할 뿐 — 장면 그래프 · revision은 편집기가 바꾼다 (applyBrand, 되돌리기 한 단계)
import { inJournal } from './media-derive';
import { sql } from 'drizzle-orm';
import { brandPresets, mediaProjectAssets } from '@lefa/db';
import { isUuid } from './analytics-events';
import { contentError } from './content-filter';
import { db } from './db';
import { LIMITS, rateLimited, SLOW_DOWN } from './limits';
import { saveMedia } from './media';
import { ASSETS_FULL, ASSETS_PER_PROJECT, fillParams, uploadKindOf } from './media-project-config';
import { BRAND_LIMITS, DEFAULT_BRAND, cleanBrandName, validateBrandData, type AppliedBrand, type BrandData } from './media-scene/brand-data';
import { mediaUrl, remove } from './storage';

export type BrandErrorCode = 'NOT_FOUND' | 'BAD_INPUT' | 'INVALID_FORMAT' | 'LIMIT' | 'RATE_LIMITED';
export type BrandError = { error: string; code: BrandErrorCode; field?: string };
export type BrandResult<T extends object = object> = ({ ok: true } & T) | BrandError;
export type BrandPreset = { id: string; name: string; data: BrandData; logo: { mediaId: string; url: string } | null; updatedAt: string };
/** 화면이 보내는 것. logo: 'remove'면 로고를 뺀다 (새 로고는 폼의 'logo' 파일) */
export type BrandInput = { name: unknown; data: unknown; logo?: unknown };

/** 프리셋 수 한도 문장 ({n}은 화면이 채운다 — BRAND_LIMITS.perUser) */
export const BRANDS_FULL = 'You can keep up to {n} saved kits. Delete one to add another.';
export const BRAND_NAME_ERROR = `Give the kit a name (up to ${BRAND_LIMITS.nameMax} characters).`;
const NOT_FOUND: BrandError = { error: 'That saved kit wasn’t found.', code: 'NOT_FOUND' };
type Exec = Pick<typeof db, 'execute'>;
type Row = Record<string, unknown>;

const toPreset = (r: Row): BrandPreset => {
  const v = validateBrandData(r.data);
  return {
    id: r.id as string, name: r.name as string, data: v.ok ? v.data : DEFAULT_BRAND,
    logo: r.logo_media_id && r.storage_key ? { mediaId: r.logo_media_id as string, url: mediaUrl(r.storage_key as string) } : null,
    updatedAt: new Date(r.updated_at as string).toISOString(),
  };
};
const SELECT = sql`select b.*, m.storage_key from brand_presets b left join media m on m.id = b.logo_media_id`;

export async function listBrands(userId: string): Promise<BrandPreset[]> {
  const rows = await db.execute(sql`${SELECT} where b.owner_id = ${userId} order by b.position, b.created_at limit ${BRAND_LIMITS.perUser * 2}`) as unknown as Row[];
  return rows.map(toPreset);
}

export async function getBrand(userId: string, id: unknown, x: Exec = db): Promise<BrandPreset | null> {
  if (!isUuid(id)) return null;
  const [r] = await x.execute(sql`${SELECT} where b.id = ${id} and b.owner_id = ${userId}`) as unknown as Row[];
  return r ? toPreset(r) : null;
}

/** 이름 · 내용 정리 (안 되면 첫 이유 — 화면은 칸 옆에 보인다) */
function cleanInput(input: BrandInput | null | undefined): { name: string; data: BrandData } | BrandError {
  const name = cleanBrandName(input?.name);
  if (!name) return { error: BRAND_NAME_ERROR, code: 'BAD_INPUT', field: 'name' };
  const rude = contentError(name);
  if (rude) return { error: rude, code: 'BAD_INPUT', field: 'name' };
  const v = validateBrandData(input?.data);
  if (!v.ok) return { error: v.issues[0]!.error, code: 'BAD_INPUT', field: v.issues[0]!.field };
  const rudeText = contentError(v.data.handle, v.data.outro); // 영상 끝에 보이는 줄
  if (rudeText) return { error: rudeText, code: 'BAD_INPUT', field: v.data.handle && contentError(v.data.handle) ? 'handle' : 'outro' };
    return { name, data: v.data };
}

/** 폼의 'logo' 파일 (없으면 null): 사진 규칙(확장자 · MIME · 크기)부터 본다 */
function logoFile(form: FormData | null | undefined): File | null | BrandError {
  const f = form?.get('logo');
  if (!(f instanceof File) || f.size <= 0) return null;
  const k = uploadKindOf(f, 'image');
  return k.ok ? f : { error: fillParams(k.error, k.params), code: 'INVALID_FORMAT', field: 'logo' };
}

/** 로고 저장: 올리기 횟수 → 파일 머리로 형식 확인 · 저장 (lib/media) */
async function saveLogo(userId: string, f: File): Promise<{ id: string } | BrandError> {
  if (await rateLimited(`upload:${userId}`, ...LIMITS.uploadsPerUser)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const r = await saveMedia(userId, f);
  return r.ok ? { id: r.id } : { error: r.error, code: 'INVALID_FORMAT', field: 'logo' };
}

/** 쓰이지 않게 된 로고 파일을 지운다 — 다른 프리셋 · 프로젝트 파일 · 작품 갤러리가 쓰면 남긴다 */
export async function dropUnusedLogo(userId: string, mediaId: string | null | undefined) {
  if (!mediaId) return;
  const gone = await db.execute(sql`delete from media m where m.id = ${mediaId} and m.owner_id = ${userId}
    and not exists (select 1 from brand_presets b where b.logo_media_id = m.id)
    and not exists (select 1 from media_project_assets a where a.media_id = m.id)
    and not exists (select 1 from project_media g where g.media_id = m.id) and not ${inJournal(sql`m.id`)} returning m.storage_key`) as unknown as { storage_key: string }[];
  for (const g of gone) await remove(g.storage_key).catch(() => {});
}

const count = async (userId: string, x: Exec) =>
  ((await x.execute(sql`select count(*)::int as n from brand_presets where owner_id = ${userId}`) as unknown as { n: number }[])[0]?.n ?? 0);

export async function createBrand(userId: string, input: BrandInput, form?: FormData | null): Promise<BrandResult<{ id: string }>> {
  const c = cleanInput(input); if ('error' in c) return c;
  const file = logoFile(form); if (file && 'error' in file) return file;
  if (await count(userId, db) >= BRAND_LIMITS.perUser) return { error: BRANDS_FULL, code: 'LIMIT' }; // 로고를 받기 전에 먼저
  let logo: string | null = null;
  if (file) { const s = await saveLogo(userId, file); if ('error' in s) return s; logo = s.id; }
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`brand-presets:${userId}`}, 0))`);
    if (await count(userId, tx) >= BRAND_LIMITS.perUser) return null;
    const [pos] = await tx.execute(sql`select coalesce(max(position) + 1, 0)::int as n from brand_presets where owner_id = ${userId}`) as unknown as { n: number }[];
    const [b] = await tx.insert(brandPresets).values({ ownerId: userId, name: c.name, data: c.data, logoMediaId: logo, position: pos?.n ?? 0 }).returning({ id: brandPresets.id });
    return b!.id;
  });
  if (!id) { await dropUnusedLogo(userId, logo); return { error: BRANDS_FULL, code: 'LIMIT' }; }
  return { ok: true, id };
}

/** 고치기: 이름 · 내용은 늘 새 값으로, 로고는 새 파일이면 바꾸고 logo 'remove'면 빼고 아니면 그대로. 이미 프로젝트에 입힌 값은 바뀌지 않는다 */
export async function updateBrand(userId: string, id: unknown, input: BrandInput, form?: FormData | null): Promise<BrandResult> {
  if (!isUuid(id)) return NOT_FOUND;
  const [own] = await db.execute(sql`select logo_media_id from brand_presets where id = ${id} and owner_id = ${userId}`) as unknown as { logo_media_id: string | null }[];
  if (!own) return NOT_FOUND;
  const c = cleanInput(input); if ('error' in c) return c;
  const file = logoFile(form); if (file && 'error' in file) return file;
  let logo = input.logo === 'remove' ? null : own.logo_media_id;
  if (file) { const s = await saveLogo(userId, file); if ('error' in s) return s; logo = s.id; }
  const [u] = await db.execute(sql`update brand_presets set name = ${c.name}, data = ${JSON.stringify(c.data)}::jsonb, logo_media_id = ${logo}, updated_at = now()
    where id = ${id} and owner_id = ${userId} returning id`) as unknown as unknown[];
  if (!u) { if (file) await dropUnusedLogo(userId, logo); return NOT_FOUND; }
  if (own.logo_media_id && own.logo_media_id !== logo) await dropUnusedLogo(userId, own.logo_media_id);
  return { ok: true };
}

/** 지우기. 이 프리셋으로 만든 프로젝트 · 입힌 값은 그대로 (로고도 그 프로젝트가 쓰는 동안 남는다) */
export async function deleteBrand(userId: string, id: unknown): Promise<BrandResult> {
  if (!isUuid(id)) return NOT_FOUND;
  const [d] = await db.execute(sql`delete from brand_presets where id = ${id} and owner_id = ${userId} returning logo_media_id`) as unknown as { logo_media_id: string | null }[];
  if (!d) return NOT_FOUND;
  await dropUnusedLogo(userId, d.logo_media_id);
  return { ok: true };
}

/** 프로젝트에 입힐 값 (로고 파일 id는 붙인 뒤에 정해진다) */
export const appliedOf = (b: BrandPreset, logoAssetId: string | null): AppliedBrand => ({ presetId: b.id, name: b.name, data: b.data, logoAssetId });

/**
 * 프리셋을 프로젝트에 붙인다 (편집기 · Quick Create의 "Use this kit"): 로고가 있으면 그 파일을 프로젝트 파일로 더하고(이미 있으면 그것), 입힐 값을 돌려준다.
 * 프로젝트에 로고가 없으면 이것이 프로젝트 로고가 된다. 장면 그래프 · revision은 그대로 — 편집기가 applyBrand로 입히고 저장한다
 */
export async function attachBrand(userId: string, projectId: unknown, brandId: unknown): Promise<BrandResult<{ brand: AppliedBrand }>> {
  if (!isUuid(projectId)) return { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
  const b = await getBrand(userId, brandId);
  if (!b) return NOT_FOUND;
  return db.transaction(async (tx): Promise<BrandResult<{ brand: AppliedBrand }>> => {
    const [p] = await tx.execute(sql`select 1 from media_projects where id = ${projectId} and owner_id = ${userId} for update`) as unknown as unknown[];
    if (!p) return { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
    if (!b.logo) return { ok: true, brand: appliedOf(b, null) };
    const [have] = await tx.execute(sql`select id from media_project_assets where project_id = ${projectId} and media_id = ${b.logo.mediaId} and kind = 'image' and status = 'ready' order by position limit 1`) as unknown as { id: string }[];
    if (have) return { ok: true, brand: appliedOf(b, have.id) };
    const [n] = await tx.execute(sql`select count(*)::int as n from media_project_assets where project_id = ${projectId} and kind = 'image' and status <> 'failed'`) as unknown as { n: number }[];
    if ((n?.n ?? 0) >= ASSETS_PER_PROJECT.image) return { error: ASSETS_FULL.image, code: 'LIMIT' };
    const [hasLogo] = await tx.execute(sql`select 1 from media_project_assets where project_id = ${projectId} and meta->>'role' = 'logo'`) as unknown as unknown[];
    const [m] = await tx.execute(sql`select bytes from media where id = ${b.logo.mediaId}`) as unknown as { bytes: number | null }[];
    const [pos] = await tx.execute(sql`select coalesce(max(position) + 1, 0)::int as n from media_project_assets where project_id = ${projectId}`) as unknown as { n: number }[];
    const [a] = await tx.insert(mediaProjectAssets).values({ projectId: projectId as string, kind: 'image', name: brandLogoName(b.name), mediaId: b.logo.mediaId, bytes: m?.bytes ?? null, status: 'ready',
      meta: { uploaded: true, from: 'brand', ...(hasLogo ? {} : { role: 'logo' }) }, position: pos?.n ?? 0 }).returning({ id: mediaProjectAssets.id });
    await tx.execute(sql`update media_projects set updated_at = now() where id = ${projectId}`);
    return { ok: true, brand: appliedOf(b, a!.id) };
  });
}

/** 프로젝트 파일 목록에 보이는 로고 파일 이름 */
export const brandLogoName = (name: string) => `${name} logo`.slice(0, 200);
