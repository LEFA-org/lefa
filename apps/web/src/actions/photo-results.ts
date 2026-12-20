// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/photo-results.ts를 부른다)
import type * as M from '@api/actions/photo-results';
import { rpc } from '@/lib/api';
export const { savePhotoResult, deletePhotoResult, applyPhotoResults, createImageProject, replaceProjectPhoto, adoptSample } = rpc<typeof M>('photo-results');
