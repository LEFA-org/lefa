import { requireViewer } from '@api/lib/auth';
import { listBrands } from '@api/lib/media-brands';
import { BRAND_LIMITS } from '@api/lib/media-scene/brand-data';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';

// Media Lab v2 · My Media › Brand (IA-14 · /studio/media/brands): 내 브랜드 프리셋 (주인만). 꺼져 있으면 404
export async function load() {
  if (!mediaV2On()) notFound();
  const v = await requireViewer('/studio/media/brands');
  return { presets: await listBrands(v.id), limit: BRAND_LIMITS.perUser, creator: v.displayName };
}
