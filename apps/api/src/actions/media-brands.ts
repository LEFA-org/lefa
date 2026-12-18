// Media Lab v2 브랜드 프리셋 (ML-105 · API-12): 만들기 · 고치기 · 지우기 · 프로젝트에 붙이기. 규칙은 lib/media-brands — 주인만, 한 사람에 BRAND_LIMITS.perUser개.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import * as b from '@api/lib/media-brands';
import { revalidatePath } from '@api/request';

export type { BrandError, BrandInput, BrandPreset } from '@api/lib/media-brands';
const SIGNED_OUT: b.BrandError = { error: 'Log in first.', code: 'NOT_FOUND' };

/** 새 프리셋. 로고는 form('logo')에 사진 하나 */
export async function createMediaBrand(input: b.BrandInput, form?: FormData | null) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await b.createBrand(v.id, input, form);
  if ('ok' in r) revalidatePath('/studio/media/brands');
  return r;
}

/** 고치기. 새 로고는 form('logo'), 로고 빼기는 input.logo = 'remove' */
export async function updateMediaBrand(id: string, input: b.BrandInput, form?: FormData | null) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await b.updateBrand(v.id, id, input, form);
  if ('ok' in r) revalidatePath('/studio/media/brands');
  return r;
}

export async function deleteMediaBrand(id: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await b.deleteBrand(v.id, id);
  if ('ok' in r) revalidatePath('/studio/media/brands');
  return r;
}

/** 편집기 · Quick Create의 "Use this kit": 로고를 프로젝트 파일로 붙이고 입힐 값을 받는다 (장면 그래프는 화면이 applyBrand로 바꾸고 저장한다) */
export async function attachMediaBrand(projectId: string, brandId: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await b.attachBrand(v.id, projectId, brandId);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}
