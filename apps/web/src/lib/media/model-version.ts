// 모델 버전 바꾸기 (ML-119)를 보일지: 연결한 작품에서 온 모델만 — 샘플 · Media Lab에서 올린 모델(숨은 작품)은 아무것도 보이지 않는다. 서버(lib/media-model-versions)가 다시 확인한다
import type { ProjectDetail } from '@api/lib/media-projects';

export const versionSwitchable = (p: Pick<ProjectDetail, 'work' | 'model' | 'source'>) => !!p.work && !!p.model && !p.model.sample && !p.model.uploaded && p.source !== 'sample';
