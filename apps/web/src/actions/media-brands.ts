// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-brands.ts를 부른다)
import type * as M from '@api/actions/media-brands';
import { rpc } from '@/lib/api';
export const { createMediaBrand, updateMediaBrand, deleteMediaBrand, attachMediaBrand } = rpc<typeof M>('media-brands');
