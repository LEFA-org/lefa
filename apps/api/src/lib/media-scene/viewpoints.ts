/** 공통 관람 포인트 (PRD v3.1 R02). media_projects.snapshot.viewpoints 에 저장한다. */
export type PhotoViewpointSource = {
  kind: 'photo'
  /** 작업 스냅샷이 사진을 가리키는 데 쓰는 파일 id */
  fileId: string
  /** 원본 방향 기준 0~1 중심 좌표 */
  cx: number
  cy: number
  /** 1 = 전체 */
  zoom: number
  /** 사진을 자르지 않고 전체를 보여 준다 (3D 장면 캡처 — 저장한 구도 그대로). 영역이나 확대를 고르면 없어진다. 선택 필드, 판 올림 없음 */
  whole?: true
}

export type ModelViewpointSource = {
  kind: 'model'
  modelRevisionId: string
  partIds: string[]
  yawDeg: number
  pitchDeg: number
  distance: number
  /** 공개·출력에 쓰는 2D 캡처 파일 id */
  captureFileId: string | null
}

export type Viewpoint = {
  id: string
  title: string
  description: string
  /** 대체 설명 (PRD R05 — 화면 읽기 프로그램이 읽는다). 없으면 제목을 읽는다 (선택 필드, 판 올림 없음) */
  alt?: string
  source: PhotoViewpointSource | ModelViewpointSource
  /** 다른 작업에서 복사해 온 경우의 출처 */
  origin?: { pointId: string; hash: string }
}

export const MAX_VIEWPOINTS = 8 // TBD
export const VIEWPOINT_TITLE_MAX = 30 // TBD
export const VIEWPOINT_DESCRIPTION_MAX = 120 // TBD
export const VIEWPOINT_ALT_MAX = 200 // TBD (스토리 장면의 대체 설명과 같은 길이)
