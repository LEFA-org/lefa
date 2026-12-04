// 동영상 한 장면을 포스터로 (S1 · IMP-02): 올리기 전에 브라우저가 1초쯤(짧으면 4분의 1 지점)을 JPEG로 그린다 — 서버는 영상을 다시 만들지 않는다.
// 못 그리면(코덱을 모름 · 시간 초과) 포스터 없이 올리고, 공개 페이지는 영상의 첫 장면을 쓴다
const WIDTH = 1280;
const wait = (v: HTMLVideoElement, event: string, ms: number) => new Promise<void>((done, fail) => {
  const timer = setTimeout(() => fail(new Error('timeout')), ms);
  v.addEventListener(event, () => { clearTimeout(timer); done(); }, { once: true });
  v.addEventListener('error', () => { clearTimeout(timer); fail(new Error('video')); }, { once: true });
});

export async function videoStill(file: File): Promise<{ poster: Blob | null; duration: number | null }> {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  let duration: number | null = null;
  try {
    await wait(v, 'loadedmetadata', 10_000);
    duration = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null;
    v.currentTime = duration ? Math.min(1, duration / 4) : 0;
    await wait(v, 'seeked', 10_000);
    if (!v.videoWidth || !v.videoHeight) return { poster: null, duration };
    const w = Math.min(WIDTH, v.videoWidth); const h = Math.round((v.videoHeight * w) / v.videoWidth);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d')?.drawImage(v, 0, 0, w, h);
    return { poster: await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.85)), duration };
  } catch { return { poster: null, duration }; }
  finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
