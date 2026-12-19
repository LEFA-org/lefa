// Photo Mode → Media Lab 이미지 프로젝트 (D30 · 0067): 촬영한 사진(photo_results)으로 이미지 프로젝트를 만들고, 편집기에서 다시 촬영한 사진으로 바꾼다.
// - 만들기(createImageProject): mode 'rebuild' = 같은 촬영 설정(ShotSnapshot)으로 3D 장면을 다시 그린다(조명 · 시점을 고칠 수 있다) · 'backdrop' = 촬영한 PNG를 배경 사진으로 쓴다.
//   모델 버전이 바뀌었거나(model_changed) 접근할 수 없거나(unavailable) Media Lab 장면으로 재현할 수 없거나(not_reproducible) 설정이 꺼져 있으면 backdrop으로 자동 대체하고 까닭(reason)을 남긴다.
// - 촬영 설정은 복사하지 않는다: media_projects.photo_result_id가 photo_results를 가리키고 로더가 거기서 읽는다. 장면 그래프에는 그 설정에서 계산한 카메라 · 환경이 들어간다.
// - 다시 촬영(replaceProjectPhoto): 장면의 글자 · 보정 · 후처리는 그대로 두고 사진(카메라 · 환경 또는 배경 사진)과 연결만 바꾼다.
// 주인만(남의 것은 NOT_FOUND). 이 파일의 타입은 웹도 읽는다 (타입만 — DB · node 모듈을 가져오지 않는 import type으로).
import type { PhotoError } from './photo-results';
import type { PhotoSourceMode, PhotoSourceReason } from './photo-results-config';

export type { PhotoSourceMode, PhotoSourceReason };

/** 만들기 입력: requestId = 브라우저가 누를 때 만든 멱등 키 (같은 값을 다시 보내면 처음 프로젝트를 돌려준다) */
export type CreateImageProjectInput = { resultId: string; requestId: string };
export type CreateImageProjectOutcome = { ok: true; projectId: string; mode: PhotoSourceMode; reason?: PhotoSourceReason; /** 같은 요청의 다시 보내기 — 새로 만들지 않았다 */ replayed: boolean } | PhotoError;
export type ReplaceProjectPhotoOutcome = { ok: true; mode: PhotoSourceMode; reason?: PhotoSourceReason; /** 새 프로젝트 revision (다음 저장의 기준) */ revision: number; /** 이미 그 사진이었다 */ replayed: boolean } | PhotoError;

/**
 * 편집기의 "3D 촬영에서 가져왔어요" 카드가 읽는 요약 (로더 photoSource). 촬영에서 온 프로젝트가 아니면 null.
 * thumbUrl = 촬영한 사진(파일이 사라졌으면 null) · modelVersion = 찍은 모델 버전 번호 · modelVersionNow = 작품의 지금 버전 번호 (둘이 다르면 "이전 버전에서 찍은 사진")
 */
export type PhotoSourceSummary = {
  resultId: string; mode: PhotoSourceMode; reason: PhotoSourceReason | null; thumbUrl: string | null; width: number | null; height: number | null;
  modelVersion: number | null; modelVersionNow: number | null;
  /** 찍은 작품 (다시 촬영 · 작품에 사용이 이 작품으로 열린다) */ workId: string | null;
};

const TODO: PhotoError = { error: 'Not ready yet.', code: 'BAD_INPUT' };
export async function createImageProject(_userId: string, _input: unknown): Promise<CreateImageProjectOutcome> { void _userId; void _input; return TODO; }
export async function replaceProjectPhoto(_userId: string, _projectId: unknown, _resultId: unknown): Promise<ReplaceProjectPhotoOutcome> { void _userId; void _projectId; void _resultId; return TODO; }
export async function photoSourceOf(_userId: string, _projectId: string): Promise<PhotoSourceSummary | null> { void _userId; void _projectId; return null; }
