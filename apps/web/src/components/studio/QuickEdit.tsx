import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, IconButton, SegmentedControl, Slider, useToast } from 'ultima-ds';
import { cropProjectPhoto, photoUses, restoreProjectPhoto } from '@/actions/studio';
import type { AlsoUsedIn } from '@api/lib/media-derive';
import { DERIVE_CONFIG, QUICK_EDIT_CONFIG, cropOutputMime, type QuickAspect } from '@api/lib/media-derive-config';
import type { StudioPhoto } from '@api/lib/queries/studio';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { START, cropOf, dragBy, drawTurned, fromCrop, nudge, outputSize, placement, sameCrop, settle, turn, turned, untouched, withAspect, zoomTo, type QuickState } from '@/lib/quick-edit';

/** Studio의 휴대폰 배치 (styles/studio.css의 760px) — 아래 시트 · 길게 누르기 안내 */
function useSheet() {
  const [on, setOn] = useState(false);
  useEffect(() => { const m = matchMedia('(max-width: 760px)'); const f = () => setOn(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return on;
}

/** 미리보기: 긴 변 previewMaxSide로 줄인 그림(큰 사진도 휴대폰 메모리 · 끌기가 버티게), W0 · H0 = 방향을 바로잡은 원본 크기, blob = 적용할 때 원본 해상도로 다시 읽는다 */
type Loaded = { img: ImageBitmap | HTMLImageElement; W0: number; H0: number; blob: Blob; url: string | null };
const dropLoaded = (l: Loaded | null) => { if (!l) return; if ('close' in l.img) l.img.close(); if (l.url) URL.revokeObjectURL(l.url); };

/** 원본 파일을 방향(EXIF)을 바로잡아 읽는다 — 서버가 남긴 Orientation을 브라우저가 반영한다. 크기는 Image로만 읽고(디코드 없이), 미리보기는 줄여서 디코드 */
async function loadImage(url: string): Promise<Loaded> {
  const blob = await (await fetch(url, { credentials: 'same-origin' })).blob();
  const src = URL.createObjectURL(blob);
  const probe = new Image(); probe.src = src;
  await new Promise<void>((ok, no) => { probe.onload = () => ok(); probe.onerror = () => no(new Error('image')); });
  const W0 = probe.naturalWidth; const H0 = probe.naturalHeight;
  const k = Math.min(1, QUICK_EDIT_CONFIG.previewMaxSide / Math.max(W0, H0));
  try {
    const w = Math.max(1, Math.round(W0 * k)); const h = Math.max(1, Math.round(H0 * k));
    let img = await createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    // 크기 옵션을 무시하는 브라우저(iOS Safari 등)는 원본 크기로 준다 — 한 번만 캔버스로 줄인다. 방향은 <img>가 바로잡아 둔 것을 그린다
    if (Math.abs(img.width - w) > 1 || Math.abs(img.height - h) > 1) {
      img.close();
      const small = document.createElement('canvas'); small.width = w; small.height = h;
      const sctx = small.getContext('2d'); if (!sctx) throw new Error('canvas');
      sctx.imageSmoothingQuality = 'high'; sctx.drawImage(probe, 0, 0, w, h);
      try { img = await createImageBitmap(small); } finally { small.width = 0; } // iOS는 캔버스 메모리를 늦게 놓는다 — 다 쓴 캔버스는 바로 비운다
    }
    URL.revokeObjectURL(src);
    return { img, W0, H0, blob, url: null };
  } catch {
    return { img: probe, W0, H0, blob, url: src }; // createImageBitmap이 없는 브라우저: 원본 그대로 (닫을 때 주소를 돌려준다)
  }
}

/**
 * 다듬은 파일: 원본을 원본 해상도로 다시 읽어 rotate → crop 순서로 긴 변 한도 안에 그리고, 다 쓰면 바로 놓는다.
 * JPEG는 흰 바탕 위에 (투명한 WebP · GIF가 검게 되지 않게). 20 MB를 넘으면 JPEG 품질을 낮춰 다시 (PNG가 넘으면 JPEG로)
 */
async function render(l: Loaded, s: QuickState, mime: 'image/png' | 'image/jpeg'): Promise<Blob | null> {
  const full = l.url ? l.img : await createImageBitmap(l.blob, { imageOrientation: 'from-image' });
  try {
    const { width: W, height: H } = turned(l.W0, l.H0, s.rotate);
    const c = cropOf(s, W, H); const out = outputSize(l.W0, l.H0, s);
    const canvas = document.createElement('canvas'); canvas.width = out.width; canvas.height = out.height;
    const ctx = canvas.getContext('2d'); if (!ctx) return null;
    const blob = (type: string, q?: number) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, q));
    const paint = (type: string) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, out.width, out.height);
      if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height); }
      ctx.imageSmoothingQuality = 'high';
      ctx.scale(out.width / (c.w * W), out.height / (c.h * H)); ctx.translate(-c.x * W, -c.y * H);
      drawTurned(ctx, full, l.W0, l.H0, s.rotate);
    };
    paint(mime);
    let b = await blob(mime, mime === 'image/jpeg' ? DERIVE_CONFIG.jpegQuality : undefined);
    if (b && b.size > DERIVE_CONFIG.maxBytes && mime === 'image/png') paint('image/jpeg');
    for (let q = DERIVE_CONFIG.jpegQuality - (mime === 'image/jpeg' ? QUICK_EDIT_CONFIG.qualityStep : 0); b && b.size > DERIVE_CONFIG.maxBytes && q >= QUICK_EDIT_CONFIG.minQuality; q -= QUICK_EDIT_CONFIG.qualityStep) b = await blob('image/jpeg', q);
    return b && b.size <= DERIVE_CONFIG.maxBytes ? b : null;
  } finally { if (full !== l.img && 'close' in full) full.close(); }
}

/**
 * 빠른 편집 Touch up (Studio IA v2 · FT-IA-B1 데스크톱 옆 패널 · BM1 휴대폰 아래 시트): 사진 한 장을 자르고(모양 · 위치 · 확대) 90°씩 돌린다.
 * 늘 최초 원본에서 시작한다(다듬은 사진이면 그 원본 + 그때의 crop). Apply 전에는 아무것도 쓰지 않는다 — Cancel · Esc · 닫기는 원본과 순서를 그대로 둔다.
 * Apply = 브라우저가 그린 파일을 올려 같은 자리 · 같은 표지로 바꾼다(cropProjectPhoto). Restore original = 원본 모양으로 돌려놓고, Apply하면 원본이 돌아온다.
 * 키보드: 방향키 = 사진 옮기기(틀에 초점), + − = 확대, R = 돌리기, C를 누르고 있으면 원본, Esc = 취소. 휴대폰은 단추만으로도 된다(48px)
 */
export function QuickEdit({ projectId, photo, name, index, total, onClose }: {
  projectId: string; photo: StudioPhoto; name: string; index: number; total: number;
  /** 닫을 때 — 적용했으면 새 사진 id */
  onClose: (applied?: string) => void;
}) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const phone = useSheet();
  const titleId = useId(); const hintId = useId();
  const srcUrl = photo.original?.url ?? photo.url;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [s, setS] = useState<QuickState>(START);
  const [view, setView] = useState<'edited' | 'original'>('edited');
  const [peek, setPeek] = useState(false); // C를 누르고 있거나 사진을 길게 누르는 동안 원본
  const [uses, setUses] = useState<AlsoUsedIn | null>(null);
  const [busy, setBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null); const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    let live = true; let got: Loaded | null = null;
    loadImage(srcUrl).then((l) => {
      if (!live) { dropLoaded(l); return; }
      got = l; setLoaded(l);
      const { width: W, height: H } = turned(l.W0, l.H0, 0);
      setS(photo.crop ? fromCrop(photo.crop, l.W0, l.H0) : settle(START, W, H));
    }, () => { if (live) setFailed(true); });
    photoUses(projectId, photo.id).then((u) => { if (live) setUses(u); }, () => {});
    return () => { live = false; dropLoaded(got); };
    // 같은 사진이면 다시 읽지 않는다 — 화면이 새로 고쳐져(변환 진행 등) photo 객체가 바뀌어도 고치던 것이 지워지지 않게
  }, [srcUrl, photo.id, projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 휴대폰 시트는 화면을 덮는다: 뒤 화면(시트가 아닌 형제들)을 inert로 — 화면 읽기 스와이프도 시트 밖으로 가지 않게. 닫으면 되돌린다
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!phone || !root.current) return;
    const off: HTMLElement[] = [];
    for (let el: HTMLElement | null = root.current; el && el !== document.body; el = el.parentElement)
      for (const sib of el.parentElement?.children ?? []) if (sib !== el && sib instanceof HTMLElement && !sib.inert && !sib.matches('.ult-toast-region') && !sib.querySelector('.ult-toast-region')) { sib.inert = true; off.push(sib); }
    return () => { for (const el of off) el.inert = false; };
  }, [phone]);
  // 틀에 초점 (열면 바로 방향키 · + − · R이 된다)
  useEffect(() => { requestAnimationFrame(() => stage.current?.focus()); }, []);
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const size = loaded ? turned(loaded.W0, loaded.H0, s.rotate) : null;
  const showOriginal = view === 'original' || peek;
  // 그리기: 편집본 = 돌린 그림 + 틀 밖 어둡게 + 흰 틀 · 삼등분 선, 원본 = 원본 전체
  useEffect(() => {
    const c = canvas.current; if (!c || !loaded || !box.w || !box.h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(box.w * dpr); c.height = Math.round(box.h * dpr);
    const ctx = c.getContext('2d'); if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, box.w, box.h);
    if (showOriginal) {
      const k = Math.min(box.w / loaded.W0, box.h / loaded.H0);
      ctx.drawImage(loaded.img, (box.w - loaded.W0 * k) / 2, (box.h - loaded.H0 * k) / 2, loaded.W0 * k, loaded.H0 * k);
      return;
    }
    const { width: W, height: H } = turned(loaded.W0, loaded.H0, s.rotate);
    const p = placement(s, W, H, box.w, box.h);
    ctx.save(); ctx.translate(p.left, p.top); ctx.scale(p.scale, p.scale); drawTurned(ctx, loaded.img, loaded.W0, loaded.H0, s.rotate); ctx.restore();
    const f = p.frame;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath(); ctx.rect(0, 0, box.w, box.h); ctx.rect(f.x, f.y, f.w, f.h); ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'; ctx.lineWidth = 1; ctx.beginPath();
    for (const i of [1, 2]) { ctx.moveTo(f.x + (f.w * i) / 3, f.y); ctx.lineTo(f.x + (f.w * i) / 3, f.y + f.h); ctx.moveTo(f.x, f.y + (f.h * i) / 3); ctx.lineTo(f.x + f.w, f.y + (f.h * i) / 3); }
    ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(f.x, f.y, f.w, f.h);
    ctx.fillStyle = '#fff'; for (const [x, y] of [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]] as const) ctx.fillRect(x - 5, y - 5, 10, 10);
  }, [loaded, s, box, showOriginal]);

  const speak = useRef(false); const [said, setSaid] = useState('');
  const edit = (fn: (s: QuickState, W: number, H: number) => QuickState, say = false) => { if (size && !busy) { speak.current = say; setS((x) => fn(x, size.width, size.height)); } };
  // 키보드 · 단추로 바꾼 것은 화면 읽기에 한 줄로 알린다 (끌기마다 말하지 않게). 위치 = 틀 가운데가 사진의 어디인가 (방향키로 옮겼을 때 새 자리를 듣는다)
  const ratioLabel = (a: QuickAspect) => (a === 'original' ? t.ctx('Original', 'shape') : a);
  useEffect(() => { if (speak.current) { speak.current = false; setSaid(t('{shape} · zoom {zoom}% · turned {deg}° · position {x}% across, {y}% down', { shape: ratioLabel(s.aspect), zoom: Math.round(s.zoom * 100), deg: s.rotate, x: Math.round(s.cx * 100), y: Math.round(s.cy * 100) })); } }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (dx: number, dy: number) => edit((x, W, H) => nudge(x, dx * QUICK_EDIT_CONFIG.nudge, dy * QUICK_EDIT_CONFIG.nudge, W, H), true);
  const zoomBy = (d: number) => edit((x, W, H) => zoomTo(x, Math.round((x.zoom + d) * 100) / 100, W, H), true);
  const rotate = () => edit((x, W, H) => turn(x, W, H), true);
  const center = () => edit((x, W, H) => settle({ ...x, cx: 0.5, cy: 0.5 }, W, H), true);
  // 원본으로: 돌리지 않고 사진 전체 (다듬은 사진이면 Apply가 원본을 되돌린다)
  const restore = () => { if (loaded && !busy) setS(settle({ ...START, aspect: 'original' }, loaded.W0, loaded.H0)); };

  // 끌기 · 두 손가락 확대 · 길게 누르면 원본
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null); const hold = useRef<ReturnType<typeof setTimeout> | null>(null); const moved = useRef(0);
  const stopHold = () => { if (hold.current) clearTimeout(hold.current); hold.current = null; };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (showOriginal && !peek) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved.current = 0;
    if (pointers.current.size === 1 && e.pointerType !== 'mouse') hold.current = setTimeout(() => { if (moved.current < 8) setPeek(true); }, 500);
    if (pointers.current.size === 2) { stopHold(); const [a, b] = [...pointers.current.values()]; pinch.current = Math.hypot(a!.x - b!.x, a!.y - b!.y); }
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const was = pointers.current.get(e.pointerId); if (!was || !size || peek) return;
    const now = { x: e.clientX, y: e.clientY }; pointers.current.set(e.pointerId, now);
    moved.current += Math.abs(now.x - was.x) + Math.abs(now.y - was.y);
    if (moved.current >= 8) stopHold();
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]; const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const k = d / pinch.current; pinch.current = d;
      edit((x, W, H) => zoomTo(x, x.zoom * k, W, H));
    } else if (pointers.current.size === 1) {
      const p = placement(s, size.width, size.height, box.w, box.h);
      edit((x, W, H) => dragBy(x, now.x - was.x, now.y - was.y, p.frame, W, H));
    }
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; stopHold(); setPeek(false); };
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); edit((x, W, H) => zoomTo(x, x.zoom * Math.exp(-e.deltaY * 0.002), W, H)); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  });

  const typing = (e: KeyboardEvent) => (e.target as HTMLElement).matches('input, textarea, select, [role=slider]');
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    // 휴대폰 시트는 화면을 덮는다 — Tab이 뒤의 화면으로 빠지지 않게 시트 안에서 돈다
    if (e.key === 'Tab' && phone) {
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"], [role=slider]')].filter((el) => el.offsetParent);
      const first = all[0]; const last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(QUICK_EDIT_CONFIG.zoomStep); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(-QUICK_EDIT_CONFIG.zoomStep); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); rotate(); }
    else if ((e.key === 'c' || e.key === 'C') && !e.repeat) setPeek(true);
  };
  const onKeyUp = (e: KeyboardEvent<HTMLDivElement>) => { if (e.key === 'c' || e.key === 'C') setPeek(false); };
  const onStageKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d && !e.altKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); e.stopPropagation(); move(d[0]!, d[1]!); }
  };

  // 바뀐 것: 다듬은 사진이 아니면 "그대로"(돌리지 않고 전체)는 적용할 게 없다. 다듬은 사진이면 그때와 같으면 없고, "그대로"면 원본으로 되돌리기
  const crop = size ? cropOf(s, size.width, size.height) : null;
  const plain = !!size && untouched(s, size.width, size.height);
  const restoring = !!photo.original && plain;
  const nothing = !crop || (!photo.original && plain) || (!!photo.crop && sameCrop({ crop, rotate: s.rotate }, photo.crop));

  const cancel = () => { if (!busy) onClose(); };
  const apply = async () => {
    if (!loaded || !crop || nothing || busy) return;
    setBusy(true);
    try {
      if (restoring) {
        const r = await restoreProjectPhoto(projectId, photo.id);
        if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); if (r.code === 'GALLERY_CHANGED' || r.code === 'NOT_FOUND') { router.refresh(); onClose(); } return; }
        toast({ title: t('Original photo is back'), tone: 'success' }); router.refresh(); onClose(r?.mediaId); return;
      }
      const file = await render(loaded, s, cropOutputMime(photo.original?.mime ?? photo.mime));
      if (!file) { toast({ title: t('This image is larger than 20 MB.'), tone: 'danger' }); return; }
      const f = new FormData(); f.append('file', file, file.type === 'image/png' ? 'photo.png' : 'photo.jpg');
      const r = await cropProjectPhoto(projectId, photo.id, f, crop, s.rotate);
      if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); if (r.code === 'GALLERY_CHANGED' || r.code === 'NOT_FOUND') { router.refresh(); onClose(); } return; }
      const u = r?.alsoUsedIn;
      toast({ title: t('Photo touched up'), description: u && (u.works || u.posts || u.profile || u.buildRecords || u.steps) ? t('The original stays where it’s already used.') : undefined, tone: 'success' });
      router.refresh(); onClose(r?.mediaId);
    } catch { toast({ title: t('Couldn’t save the photo. Check your connection and try again.'), tone: 'danger' }); }
    finally { setBusy(false); }
  };

  const places = uses ? [uses.works ? t.plural(uses.works, 'work') : null, uses.posts ? t.plural(uses.posts, 'post') : null, uses.profile ? t('Your profile') : null,
    uses.buildRecords || uses.steps ? t('Build records and instructions') : null].filter(Boolean) as string[] : [];

  return (
    <div ref={root} className="lf-qe" role="dialog" aria-modal={phone || undefined} aria-labelledby={titleId} onKeyDown={onKey} onKeyUp={onKeyUp}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPeek(false); }}>
      <span className="lf-visually-hidden" role="status" aria-live="polite">{said}</span>
      <div className="lf-qe__main">
        <div className="lf-qe__head">
          <h2 className="lf-h2">{name}</h2>
          <span className="lf-caption">{t('Touching up · {ratio}', { ratio: ratioLabel(s.aspect) })}</span>
        </div>
        <div ref={stage} className="lf-qe__stage" tabIndex={0} role="group" aria-roledescription={t('crop frame')} aria-label={showOriginal ? t('Original photo') : t('Crop frame for {name}', { name })} aria-describedby={hintId}
          data-view={showOriginal ? 'original' : 'edited'} data-busy={busy || undefined}
          onKeyDown={onStageKey} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={(e) => e.preventDefault()}>
          <canvas ref={canvas} aria-hidden />
          {!loaded && <span className="lf-caption lf-qe__loading">{failed ? t('Couldn’t open the photo.') : t('Opening the photo…')}</span>}
        </div>
        <p id={hintId} className="lf-caption">{phone ? t('Drag the photo inside the frame. Pinch to zoom.') : t('Drag inside the frame to move the photo. Scroll or pinch to zoom.')}</p>
      </div>

      <section className="lf-qe__panel" aria-labelledby={titleId}>
        <div className="lf-qe__top">
          <span className="lf-qe__grab" aria-hidden />
          <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
            <h2 id={titleId} className="lf-h2">{t('Touch up')}</h2>
            <span className="lf-caption lf-clamp1">{name} · {t.ctx('{n} of {total}', 'item', { n: index + 1, total })}</span>
          </div>
          <IconButton variant="ghost" icon={<X size={18} />} aria-label={t('Cancel')} onClick={cancel} disabled={busy} />
        </div>
        <div className="lf-qe__body">
          <div className="lf-qe__group">
            <b>{t('Compare')}</b>
            <SegmentedControl aria-label={t('Compare')} value={showOriginal ? 'original' : 'edited'} onValueChange={(v) => setView(v as 'edited' | 'original')}
              options={[{ value: 'edited', label: t.ctx('Edited', 'compare') }, { value: 'original', label: t.ctx('Original', 'compare') }]} />
            <span className="lf-caption">{phone ? t('Or press and hold the photo to see the original.') : t('Or hold C on your keyboard to see the original.')}</span>
          </div>
          <div className="lf-qe__group">
            <b>{t('Shape')}</b>
            <SegmentedControl aria-label={t('Shape')} value={s.aspect} onValueChange={(a) => edit((x, W, H) => withAspect(x, a as QuickAspect, W, H))}
              options={QUICK_EDIT_CONFIG.aspects.map((a) => ({ value: a, label: ratioLabel(a), disabled: showOriginal || busy }))} />
            <span className="lf-caption">{t('The gallery shows photos at 4:3. Other shapes are for posts.')}</span>
          </div>
          <div className="lf-qe__group">
            <b>{t.ctx('Turn', 'photo')}</b>
            <div><Button variant="secondary" leadingIcon={<RotateCw size={16} />} onClick={rotate} disabled={!loaded || showOriginal || busy}>{t('Turn 90°')}</Button></div>
            <span className="lf-caption">{t('Turns the photo clockwise. Press R on a keyboard.')}</span>
          </div>
          <div className="lf-qe__group">
            <div className="lf-row" style={{ gap: 8 }}><b>{t('Position')}</b><Button variant="ghost" size="sm" onClick={center} disabled={!loaded || showOriginal || busy}>{t.ctx('Center', 'photo')}</Button></div>
            <div className="lf-row lf-qe__arrows" role="group" aria-label={t('Position')}>
              <IconButton variant="secondary" icon={<ArrowLeft size={18} />} aria-label={t('Move left')} onClick={() => move(-1, 0)} disabled={!loaded || showOriginal || busy} />
              <IconButton variant="secondary" icon={<ArrowUp size={18} />} aria-label={t.ctx('Move up', 'photo')} onClick={() => move(0, -1)} disabled={!loaded || showOriginal || busy} />
              <IconButton variant="secondary" icon={<ArrowDown size={18} />} aria-label={t.ctx('Move down', 'photo')} onClick={() => move(0, 1)} disabled={!loaded || showOriginal || busy} />
              <IconButton variant="secondary" icon={<ArrowRight size={18} />} aria-label={t('Move right')} onClick={() => move(1, 0)} disabled={!loaded || showOriginal || busy} />
            </div>
            <span className="lf-caption">{phone ? t('Drag the photo, or tap the arrows.') : t('Drag the photo, or use the arrows (arrow keys move it too).')}</span>
          </div>
          <div className="lf-qe__group">
            <b id={`${titleId}-zoom`}>{t('Zoom')}</b>
            <div className="lf-row lf-qe__zoom">
              <IconButton variant="secondary" icon={<ZoomOut size={18} />} aria-label={t('Zoom out')} onClick={() => zoomBy(-QUICK_EDIT_CONFIG.zoomStep)} disabled={!loaded || showOriginal || busy || s.zoom <= 1} />
              <Slider className="lf-grow" aria-labelledby={`${titleId}-zoom`} min={100} max={QUICK_EDIT_CONFIG.zoomMax * 100} step={5} value={Math.round(s.zoom * 100)}
                format={(v) => `${v} %`} disabled={!loaded || showOriginal || busy} onChange={(v) => edit((x, W, H) => zoomTo(x, v / 100, W, H))} />
              <IconButton variant="secondary" icon={<ZoomIn size={18} />} aria-label={t('Zoom in')} onClick={() => zoomBy(QUICK_EDIT_CONFIG.zoomStep)} disabled={!loaded || showOriginal || busy || s.zoom >= QUICK_EDIT_CONFIG.zoomMax} />
              <span className="lf-qe__pct" aria-hidden>{Math.round(s.zoom * 100)} %</span>
            </div>
          </div>
          {photo.original && (
            <div className="lf-qe__group">
              <div><Button variant="ghost" leadingIcon={<RotateCcw size={16} />} disabled={!loaded || busy || restoring} onClick={restore}>{t('Restore original')}</Button></div>
              {restoring && <span className="lf-caption" role="status">{t('Apply puts the original photo back in this place.')}</span>}
            </div>
          )}
          {places.length > 0 && <p className="lf-caption lf-qe__uses">{t('This photo is also used in: {places}. The original stays visible there.', { places: places.join(', ') })}</p>}
          {uses?.published && <p className="lf-caption">{t('This work is public. Visitors keep seeing the current photo until you publish changes.')}</p>}
          <p className="lf-caption">{t('The original photo stays as it is. Apply saves an edited copy for this work.')}</p>
        </div>
        <div className="lf-qe__foot">
          <Button variant="secondary" onClick={cancel} disabled={busy}>{t('Cancel')}</Button>
          <Button variant="primary" loading={busy} disabled={nothing || !loaded} onClick={apply}>{t.ctx('Apply', 'edit')}</Button>
        </div>
      </section>
    </div>
  );
}
