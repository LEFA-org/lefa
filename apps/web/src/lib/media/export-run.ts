// Media Lab v2 내보내기를 이 탭에서 시작한다 (MLX01 Start export · MLS06c Try again): 서버가 잡은 자리(토큰) + 프로젝트 스냅샷 → lib/media/runner.
// 진행 · 끝 · 실패 · 끊김 · 대기열은 지금 Media Lab의 실행기를 그대로 쓴다. 가벼운 파일 — 그리기 코드(three · mediabunny)는 실행기가 import()로 받는다
import type { ExportAsset, ExportSettingsV2 } from '@api/lib/media-export-jobs';
import type { MediaAspect, MediaFormat } from '@api/lib/media-config';
import type { MediaSettings } from '@api/lib/media-jobs';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import { reflowSnapshot } from '@api/lib/media-scene/reflow';
import { carouselSlides } from '@api/lib/media-scene/photo-p3';
import { startRun } from './runner';
import type { ProjectRun } from './scene-render';
import { makeT } from '@/lib/i18n';
import { textFormatter } from './text-format';

export type ExportJobInput = { jobId: string; token: string; revisionId: string | null; kind: 'image' | 'video'; aspect: MediaAspect; format: MediaFormat; settings: MediaSettings & { v2: ExportSettingsV2 } };

/** 스냅샷 → 그릴 것. 비율을 바꿔 내보내면 그 비율로 평가한다 (카메라 구도는 비율마다 다시 맞추고, 글자 · 얹은 것은 그 비율에서 따로 둔 자리 — 없으면 그 비율의 안전영역 안으로 다시 놓는다: reflowSnapshot, 편집기 미리보기와 같은 것) */
export function projectRun(snapshot: ProjectSnapshot, assets: ExportAsset[], aspect: MediaAspect, v2: ExportSettingsV2): ProjectRun {
  const view = reflowSnapshot(snapshot, aspect);
  const lang = typeof document === 'undefined' ? 'en' : document.documentElement.lang;
  const locale = lang.startsWith('ko') ? 'ko' : lang.startsWith('ja') ? 'ja' : 'en';
  return {
    format: textFormatter(makeT(locale)), // 화면 언어로 — 미리보기와 같은 글자
    snapshot: view,
    assets: assets.map((a) => ({ id: a.id, kind: a.kind, url: a.url, revisionId: a.revisionId, credit: a.credit ?? null, ...(a.creditOnly ? { creditOnly: true } : {}) })),
    fps: v2.fps, frames: v2.frames, seconds: v2.seconds, still: v2.frame,
    // Photo carousel (P3): 서버가 얼린 설정이 "장면마다 한 장"이면 슬라이드 프레임을 같은 순수 함수로 (미리보기의 슬라이드 이동과 같은 프레임)
    ...(v2.carousel ? { carousel: carouselSlides(view, v2.carousel.slides).slides.map((x) => x.frame) } : {}),
  };
}

/** snapshot = 이 작업에 얼린 것 (startExport · retryExport 결과의 snapshot, 작업 화면 로더의 frozen) — 편집기가 들고 있던 것이 아니다 */
export function beginExport(j: ExportJobInput, snapshot: ProjectSnapshot, assets: ExportAsset[], title: string) {
  return startRun({
    id: j.jobId, token: j.token, kind: j.kind, aspect: j.aspect, format: j.format, revisionId: j.revisionId ?? '', settings: j.settings,
    // 모델은 이 작업에 고정한 버전으로 (다시 하기 · 대기열: 그 뒤에 프로젝트의 버전을 바꿨어도)
    labels: { title, byline: '' }, title, project: projectRun(snapshot, j.revisionId ? assets.map((a) => (a.kind === 'model' ? { ...a, revisionId: j.revisionId } : a)) : assets, j.aspect, j.settings.v2),
  });
}
