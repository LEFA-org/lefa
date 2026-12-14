// Media Lab 작업 실행기 (MED15 · MED19): 서버가 자리를 내준 작업(토큰)을 이 탭에서 끝까지 만든다 — 한 번에 하나.
// 화면을 옮겨도(같은 탭 안) 계속 돈다: 뷰어는 화면 밖 상자에 두고, 진행은 구독으로 알린다. 새로 고치거나 탭을 닫으면 멈춘다
// (그 탭의 sessionStorage에 남은 토큰으로 다음에 interrupted로 알린다 — 한도에 세지 않는다).
// 만드는 동안 MEDIA_CONFIG.heartbeatMs마다 서버에 진행률을 알리고, 끝나면 파일 머리를 확인한 뒤 finish (맞지 않으면 fail)
import { failMedia, finishMedia, interruptMedia, mediaProgress } from '@/actions/media';
import { MEDIA_CONFIG, type MediaAspect, type MediaFormat } from '@api/lib/media-config';
import { stoppedAtNote } from '@api/lib/media-export/render-plan';
import type { MediaSettings } from '@api/lib/media-jobs';
import { outputSize, turntable } from '@api/lib/media-layout';
import { loadModel } from './model';
import type { Labels } from './render';
import type { ProjectRun } from './scene-render';
import { saveResult, thumbOf } from './store';

/** project: Media Lab v2 내보내기 — 회전 영상 대신 프로젝트 스냅샷을 그린다 (./scene-render). 나머지(진행 알림 · 끝 · 실패 · 저장 · 대기열)는 같다 */
export type RunJob = { id: string; token: string; kind: 'image' | 'video'; aspect: MediaAspect; format: MediaFormat; revisionId: string; settings: MediaSettings; labels: Labels; title: string; project?: ProjectRun };
export type RunState = {
  stage: 'loading' | 'frames' | 'encoding' | 'ready' | 'failed' | 'cancelled';
  frame: number; frames: number; startedAt: number; error: string | null;
  /** 시간 안에 못 받아 대체 글꼴로 그린 글꼴 이름 (슬라이스 C — 내보내기는 멈추지 않고 알린다) */
  fontsFailed: string[];
  /** Photo carousel (P3): 낱장들 · zip을 만들지 못했나 (낱장은 그대로 받을 수 있다). blob은 그 zip — 못 만들었으면 null */
  slides: Blob[] | null; zipFailed: boolean;
  blob: Blob | null; format: MediaFormat; codec: string | null; width: number; height: number;
  /** 지금 그리는 프레임 (출력 크기) — 화면에 붙여 진행을 보인다 */
  canvas: HTMLCanvasElement;
};
/** keep: 다 됐는데 이 기기 저장소에 넣지 못했다 (사생활 보호 모드 등) — 이 탭이 살아 있는 동안 파일을 쥐고 있는다 */
type Run = { job: RunJob; state: RunState; listeners: Set<(s: RunState) => void>; abort: AbortController; keep: boolean };

const runs = new Map<string, Run>();
const KEY = (id: string) => `lefa:media-token:${id}`;
const ended = new Set<() => void>();
const DONE = ['ready', 'failed', 'cancelled'];

export const runOf = (id: string) => runs.get(id) ?? null;
/** 이 탭이 지금 무언가를 만드는 중인지 (대기열은 끝나기를 기다린다) */
export const activeHere = () => [...runs.values()].some((r) => !DONE.includes(r.state.stage));
/** 이 탭의 실행이 끝날 때마다 (다 됨 · 실패 · 취소) — 대기열의 다음 것을 시작한다 (lib/media/queue) */
export function onRunEnd(f: () => void): () => void { ended.add(f); return () => { ended.delete(f); }; }
/** 다른 화면에서 시작한 실행이 끝나기 전에 탭이 다시 열렸는지: 토큰은 있는데 실행이 없다 */
export const orphanToken = (id: string) => (runs.has(id) ? null : sessionStorage.getItem(KEY(id)));
export function subscribe(id: string, f: (s: RunState) => void): () => void {
  const r = runs.get(id); if (!r) return () => undefined;
  r.listeners.add(f); f(r.state);
  return () => { r.listeners.delete(f); release(r); };
}
/** 끝났고 보는 화면이 없으면 놓는다 (결과는 이 기기 저장소에서 다시 읽는다) */
function release(r: Run) {
  if (r.listeners.size || r.keep || !DONE.includes(r.state.stage)) return;
  runs.delete(r.job.id);
}
export function cancelRun(id: string) { runs.get(id)?.abort.abort(); }

/** 새로 고침으로 잃은 작업을 서버에 알린다 (토큰이 있을 때만) */
export async function reportOrphan(id: string): Promise<boolean> {
  const token = orphanToken(id); if (!token) return false;
  sessionStorage.removeItem(KEY(id));
  await interruptMedia(token).catch(() => undefined);
  return true;
}

/** 0 ~ 100: 불러오기 10, 프레임 85, 인코딩 마무리 5 */
export const percent = (s: RunState) => (s.stage === 'ready' ? 100 : s.stage === 'loading' ? 5 : s.stage === 'encoding' ? 95 : Math.round(10 + (s.frame / Math.max(1, s.frames)) * 85));

export function startRun(job: RunJob): Run {
  const existing = runs.get(job.id); if (existing) return existing;
  sessionStorage.setItem(KEY(job.id), job.token);
  const size = outputSize(job.kind, job.aspect, job.settings.smaller);
  const canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height;
  const frames = job.kind === 'video' ? (job.project ? job.project.frames : turntable(job.settings.speed).frames) : job.project?.carousel ? job.project.carousel.length : 1;
  const run: Run = { job, listeners: new Set(), abort: new AbortController(), state: { stage: 'loading', frame: 0, frames, startedAt: Date.now(), error: null, fontsFailed: [], slides: null, zipFailed: false, blob: null, format: job.format, codec: null, width: size.width, height: size.height, canvas }, keep: false };
  runs.set(job.id, run);
  void execute(run);
  return run;
}

function emit(run: Run, patch: Partial<RunState>) {
  run.state = { ...run.state, ...patch };
  for (const f of run.listeners) f(run.state);
}

async function execute(run: Run) {
  const { job } = run; const signal = run.abort.signal;
  const size = { width: run.state.width, height: run.state.height };
  // 화면 밖 상자 (미리보기와 같은 비율) — 뷰어의 첫 화면 구도가 미리보기와 같게
  const host = document.createElement('div');
  const w = 360; host.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${Math.round((w * size.height) / size.width)}px;pointer-events:none`;
  host.setAttribute('aria-hidden', 'true'); document.body.append(host);
  let beat: ReturnType<typeof setInterval> | null = null;
  const done = () => { if (beat) clearInterval(beat); sessionStorage.removeItem(KEY(job.id)); };
  let model: Awaited<ReturnType<typeof loadModel>> | null = null;
  try {
    // 서버가 끊김(interrupted) · 더 이상 만들지 않음(gone: 다른 탭이나 Ops가 취소했다)이라 하면 끝까지 그리지 않고 멈춘다
    beat = setInterval(() => { void mediaProgress(job.token, percent(run.state)).then((r) => { if ('code' in r && (r.code === 'interrupted' || r.code === 'gone')) run.abort.abort(); }).catch(() => undefined); }, MEDIA_CONFIG.heartbeatMs);
    let blob: Blob | null; let format = job.format; let codec: string | null = null; let slides: Blob[] | null = null; let zipFailed = false;
    // 렌더 · 인코딩 코드는 여기서야 받는다 (lib/media/render · video · scene-render)
    const r = await import('./render');
    if (job.project?.carousel) {
      // Photo carousel (P3): 장면마다 한 장 → 각 장 확인 → zip (한 번 = 이미지 1개 — 서버 줄은 하나). 서버에 올리지 않는다
      const sr = await import('./scene-render'); const cr = await import('./carousel');
      const out = await sr.renderCarousel(job.project, { format: job.format as 'png' | 'jpg', size, canvas: run.state.canvas, signal,
        onProgress: (p) => emit(run, { stage: p.stage, frame: p.frame }), onFontsFailed: (fonts) => emit(run, { fontsFailed: fonts }) });
      slides = out.slides; blob = null;
      for (const sl of slides) { const bad = await r.checkFile(sl, { format, size }); if (bad) throw new Error(bad); }
      emit(run, { stage: 'encoding', frame: run.state.frames });
      try { blob = await cr.buildZip(slides, slides.map((_, i) => cr.slideFileName(job.title, job.aspect, i, slides!.length, format))); } catch { zipFailed = true; }
    } else if (job.project) {
      const sr = await import('./scene-render');
      const out = await sr.renderProject(job.project, { kind: job.kind, format: job.format, size, canvas: run.state.canvas, signal,
        onProgress: (p) => emit(run, { stage: p.stage, frame: p.frame, ...(p.format ? { format: p.format } : {}) }), onFontsFailed: (fonts) => emit(run, { fontsFailed: fonts }) });
      blob = out.blob; format = out.format; codec = out.codec;
    } else {
      const v = job.kind === 'video' ? await import('./video') : null;
      model = await loadModel(host, job.revisionId, { camera: job.settings.camera, signal });
      const { viewer, bounds } = model;
      if (job.settings.camera) viewer.setCamera(job.settings.camera);
      r.applyViewShift(viewer, size, job.settings.text);
      const base = { bounds, size, background: job.settings.background, text: job.settings.text, labels: job.labels };
      if (job.kind === 'image') {
        emit(run, { stage: 'frames', frame: 0 });
        blob = await r.renderImage(viewer, { ...base, format: job.format as 'png' | 'jpg' });
        const img = await createImageBitmap(blob); const c = run.state.canvas.getContext('2d')!; c.drawImage(img, 0, 0); img.close();
      } else {
        const path = await v!.videoPath(size);
        if (!path) throw new Error('This browser can’t make videos. Try a recent Chrome, Edge or Safari, or make an image instead.');
        emit(run, { stage: 'frames', frame: 0, format: path.format });
        const out = await v!.renderTurntable(viewer, { ...base, speed: job.settings.speed, clockwise: job.settings.clockwise, path, start: viewer.getCamera(), canvas: run.state.canvas },
          (p) => emit(run, { stage: p.stage, frame: p.frame }), signal);
        blob = out.blob; format = out.format; codec = out.codec;
      }
    }
    if (!slides) {
      const bad = await r.checkFile(blob!, { format, size, seconds: job.kind === 'video' ? (job.project ? job.project.seconds : turntable(job.settings.speed).seconds) : undefined });
      if (bad) throw new Error(bad);
    }
    const bytes = slides ? slides.reduce((n, x) => n + x.size, 0) : blob!.size; // 캐러셀은 낱장의 합 (zip은 같은 크기에 머리만 더한다)
    const fin = await finishMedia(job.token, { format, width: size.width, height: size.height, bytes });
    if ('error' in fin) throw new Error(fin.error);
    // 캐러셀: 저장소에는 zip 하나만 (낱장은 zip에서 다시 꺼낸다). zip을 못 만들었을 때만 낱장을 넣는다
    const keepBlob = blob ?? slides![0]!;
    run.keep = (await saveResult({ jobId: job.id, blob: keepBlob, name: job.title, thumb: thumbOf(run.state.canvas, size.width, size.height), at: Date.now(), ...(slides && !blob ? { slides } : {}) })) === null;
    emit(run, { stage: 'ready', blob, slides, zipFailed, format, codec, frame: run.state.frames });
  } catch (e) {
    if ((e instanceof Error && e.name === 'Cancelled') || signal.aborted) { emit(run, { stage: 'cancelled' }); }
    else {
      const message = e instanceof Error ? e.message : String(e);
      // 메모리가 모자라 인코더 · 그래픽이 죽은 경우를 알아듣게 (MED17)
      const oom = /memory|allocation|context lost|OOM/i.test(message);
      // v2 내보내기는 멈춘 프레임을 덧붙인다 (MLS06c "The video stopped at frame 412 of 600") — 화면이 다시 읽는다
      const at = job.project && job.kind === 'video' && run.state.stage === 'frames' && run.state.frame > 0 ? stoppedAtNote(run.state.frame, run.state.frames) : '';
      const reason = (oom ? 'This device ran out of memory while saving the file.' : message) + at;
      await failMedia(job.token, reason).catch(() => undefined);
      emit(run, { stage: 'failed', error: reason });
    }
  } finally {
    done();
    // GPU를 바로 돌려준다 (작업마다 WebGL 문맥을 새로 만든다). 다 됐으면 화면은 파일을 보이니 출력 크기 캔버스도 (실패는 마지막 프레임을 흐리게 남긴다 — MED17)
    model?.viewer.renderer.forceContextLoss(); model?.viewer.dispose(); host.remove();
    if (run.state.stage === 'ready') run.state.canvas.width = run.state.canvas.height = 0;
    release(run);
    for (const f of ended) f();
  }
}
