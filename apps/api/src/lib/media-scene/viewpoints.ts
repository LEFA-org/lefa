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
  source: PhotoViewpointSource | ModelViewpointSource
  /** 다른 작업에서 복사해 온 경우의 출처 */
  origin?: { pointId: string; hash: string }
}

export const MAX_VIEWPOINTS = 8 // TBD
export const VIEWPOINT_TITLE_MAX = 60 // TBD
export const VIEWPOINT_DESCRIPTION_MAX = 200 // TBD
