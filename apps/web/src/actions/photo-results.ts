// 만든 파일 — 이 모양은 다른 액션 파일과 같다 (apps/api/src/actions/photo-results.ts를 부른다)
import type * as M from '@api/actions/photo-results';
import { rpc } from '@/lib/api';
export type { ApplyOutcome, DeleteOutcome, PhotoError, PhotoResultView, SaveInput, SaveOutcome } from '@api/actions/photo-results';
export const { savePhotoResult, deletePhotoResult, applyPhotoResults } = rpc<typeof M>('photo-results');
