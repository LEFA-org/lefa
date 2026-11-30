// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/annotations.ts를 부른다)
import type * as M from '@api/actions/annotations';
import { rpc } from '@/lib/api';
export type { AnnotationInput, AnnotationResult, BulkResult } from '@api/actions/annotations';
export const { addAnnotation, setAnnotationStatus, bulkAnnotationStatus } = rpc<typeof M>('annotations');
