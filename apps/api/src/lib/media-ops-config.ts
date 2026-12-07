// Ops › Media (IA-22) 거르기 값 — 웹 화면도 읽는다 (DB 없이). 규칙 · 쿼리는 lib/media-ops
import type { MediaJobStatus } from '@lefa/db';
import { MEDIA_ERROR_CODES } from './media-export/errors';

/** 작업 상태 거르기: media_jobs 상태 + stuck(소식이 끊긴 rendering). rendering은 소식이 살아 있는 것만 */
export const OPS_JOB_STATES = ['rendering', 'stuck', 'ready', 'failed', 'cancelled', 'interrupted'] as const satisfies readonly (MediaJobStatus | 'stuck')[];
export type OpsJobState = (typeof OPS_JOB_STATES)[number];
/** 실패의 오류 코드 + UNKNOWN (문장이 아는 코드와 맞지 않을 때) */
export const OPS_ERROR_CODES = [...MEDIA_ERROR_CODES, 'UNKNOWN'] as const;
export type OpsErrorCode = (typeof OPS_ERROR_CODES)[number];
/** 기간 (UTC 오늘 포함 N일, all = 처음부터) */
export const OPS_DAYS = ['1', '7', '30', '90', 'all'] as const;
export type OpsDays = (typeof OPS_DAYS)[number];
export const OPS_PROJECT_STATUSES = ['draft', 'ready', 'archived'] as const;
/** Media Lab에서 올린 모델 버전의 상태: uploaded = waiting, failed는 취소(step cancelled)와 나머지로 */
export const OPS_UPLOAD_STATES = ['waiting', 'converting', 'ready', 'failed', 'cancelled'] as const;
export type OpsUploadState = (typeof OPS_UPLOAD_STATES)[number];
/** 사용량 기간 */
export const USAGE_DAYS = [7, 30, 90] as const;
export type UsageDays = (typeof USAGE_DAYS)[number];
/** 목록 한 번에 보이는 수 (최근 것부터) */
export const OPS_LIST_MAX = 100;
