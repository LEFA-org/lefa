// 전시 포스터 (/studio/portfolio/labels?kind=poster, 시안 7-20 · 7-21): 양식 · 크기 · 넣을 내용을 고르고 PNG · PDF로 받는다.
// 미리보기 · 양식 그림 · 파일은 모두 lib/poster의 같은 배치를 그린다. 전부 브라우저에서 만든다
import { ArrowLeft, Check, CircleCheck, FileDown, Image as ImageIcon, Smartphone, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, NativeSelect, SegmentedControl, useToast } from 'ultima-ds';
import Link from '@/components/Link';
import { dayText } from '@/lib/exhibition';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import { layoutPoster, POSTER_DPI, POSTER_JPEG_QUALITY, POSTER_SIZES, POSTER_TEMPLATES, posterPdf, type PosterInput, type PosterSize, type PosterTemplate } from '@/lib/poster';
import { mmToPx, qrMatrix, type Measure, type Weight } from '@/lib/qr-label';
import type { load } from '@api/loaders/studio-portfolio-labels';
import { download, KindTabs } from './print-bits';
import '@/styles/qr-labels.css';

type Data = Awaited<ReturnType<typeof load>>;
type Images = Map<string, HTMLImageElement>;
type Show = { when: boolean; intro: boolean; address: boolean };

const TEMPLATE: Record<PosterTemplate, { name: string; note: string }> = {
  photo: { name: 'Big photo', note: 'One featured work' },
  grid: { name: 'Work collection', note: 'Viewing order' },
  text: { name: 'Mostly text', note: 'No photos' },
};
/** 화면 미리보기 · 양식 그림의 폭(px) — 내려받는 해상도(POSTER_DPI)의 큰 canvas는 받을 때만 만든다 */
const PREVIEW_PX = 960, THUMB_PX = 360;

function inputOf(d: Data, t: T, template: PosterTemplate, size: PosterSize, show: Show): PosterInput {
  const x = d.selected!, p = d.poster!;
  const days = [x.starts, x.ends && x.ends !== x.starts ? x.ends : null].filter((v): v is string => !!v);
  // 같은 해면 끝 날짜의 해를 적지 않는다. 한국어 날짜 끝의 마침표는 뗀다
  const day = (iso: string, i: number) => (i && iso.slice(0, 4) === days[0]!.slice(0, 4)
    ? t.date(`${iso}T00:00:00Z`, { month: t.locale === 'en' ? 'short' : 'numeric', day: 'numeric', timeZone: 'UTC' })
    : dayText(t, iso)).replace(/\.$/, '');
  return {
    template, size, title: x.title,
    kicker: p.role === 'Solo exhibitor' ? t('Solo exhibition by {name}', { name: d.name }) : d.name,
    orderNote: t('Walk round in number order'),
    intro: show.intro ? p.intro : '',
    period: show.when ? days.map(day) : [], venue: show.when ? x.venue : '',
    address: show.address ? d.link?.text : undefined, url: d.link?.url ?? null,
    works: p.works, more: (n) => t('And {n} more works', { n }),
  };
}

/** 배치를 canvas에 그린다. width = canvas의 폭(px). 글꼴은 앱의 것 */
async function drawPoster(input: PosterInput, width: number | null, images: Images) {
  const family = getComputedStyle(document.body).fontFamily;
  const letters = [input.title, input.kicker, input.orderNote, input.intro, ...input.period, input.venue, input.address, input.more(0), ...input.works.map((w) => w.title), '0123456789–…'].join('');
  await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 40px ${family}`, letters).catch(() => [])));
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const font = (px: number, weight: Weight) => `${weight} ${px}px ${family}`;
  const measure: Measure = (text, size, weight) => { g.font = font(100, weight); return (g.measureText(text).width / 100) * size; };
  const { w, h, ops } = layoutPoster(input, measure);
  canvas.width = width ?? mmToPx(w, POSTER_DPI);
  canvas.height = width ? Math.round((width * h) / w) : mmToPx(h, POSTER_DPI);
  const k = canvas.width / w;
  const px = (mm: number) => mm * k;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingQuality = 'high';
  for (const op of ops) {
    if (op.kind === 'text') { g.font = font(px(op.size), op.weight); g.fillStyle = op.color; g.fillText(op.text, px(op.x), px(op.y)); }
    else if (op.kind === 'rect') { g.fillStyle = op.color; g.fillRect(px(op.x), px(op.y), px(op.w), px(op.h)); }
    else if (op.kind === 'image') {
      const img = op.src ? images.get(op.src) : undefined;
      if (!img) { g.fillStyle = '#e8e8e8'; g.fillRect(px(op.x), px(op.y), px(op.w), px(op.h)); continue; }
      // 칸을 채우고 넘치는 쪽은 가운데를 남겨 자른다
      const scale = Math.max(px(op.w) / img.naturalWidth, px(op.h) / img.naturalHeight);
      const sw = px(op.w) / scale, sh = px(op.h) / scale;
      g.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, px(op.x), px(op.y), px(op.w), px(op.h));
    } else if (op.kind === 'box') {
      g.strokeStyle = '#bbbbbb'; g.lineWidth = px(0.6); g.setLineDash([px(3), px(2)]); g.strokeRect(px(op.x), px(op.y), px(op.size), px(op.size)); g.setLineDash([]);
    } else {
      const matrix = qrMatrix(op.url), n = matrix.length;
      const at = (start: number, i: number) => Math.round(px(start + (op.size * i) / n));
      g.fillStyle = '#000000';
      matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) g.fillRect(at(op.x, c), at(op.y, r), at(op.x, c + 1) - at(op.x, c), at(op.y, r + 1) - at(op.y, r)); }));
    }
  }
  return { canvas, ops };
}

/** 그려 둔 canvas를 화면의 것에 옮긴다 (빨리 바꿔도 앞의 그리기가 뒤를 덮지 않게) */
function usePoster(input: PosterInput | null, width: number, images: Images | null) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const key = input && JSON.stringify(input);
  useEffect(() => {
    setReady(false);
    if (!input || !images) return;
    let stale = false;
    void drawPoster(input, width, images).then(({ canvas }) => {
      const c = ref.current;
      if (stale || !c) return;
      c.width = canvas.width; c.height = canvas.height; c.getContext('2d')!.drawImage(canvas, 0, 0);
      setReady(true);
    });
    return () => { stale = true; };
  }, [key, width, images]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ref, ready };
}

function Thumb({ input, images }: { input: PosterInput; images: Images | null }) {
  const { ref, ready } = usePoster(input, THUMB_PX, images);
  return <canvas ref={ref} aria-hidden data-ready={ready || undefined} style={{ aspectRatio: '297 / 420' }} />;
}

export default function PosterMaker({ d }: { d: Data }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const x = d.selected, works = d.poster?.works ?? [];
  const hasPhoto = works.some((w) => w.image);
  const [chosen, setTemplate] = useState<PosterTemplate>('photo');
  const template: PosterTemplate = hasPhoto ? chosen : 'text';
  const [size, setSize] = useState<PosterSize>('a3');
  const [show, setShow] = useState<Show>({ when: true, intro: true, address: true });
  const [images, setImages] = useState<Images | null>(null);
  const [busy, setBusy] = useState(false);

  // 작품 사진을 한 번 읽어 둔다 (같은 출처 /files — canvas가 잠기지 않는다)
  const sources = works.flatMap((w) => (w.image ? [w.image] : [])).join('\n');
  useEffect(() => {
    let stale = false;
    setImages(null);
    const loaded: Images = new Map();
    void Promise.all(sources.split('\n').filter(Boolean).map(async (src) => {
      const img = new Image(); img.src = src;
      try { await img.decode(); loaded.set(src, img); } catch { /* 못 읽은 사진은 회색 칸, 내려받기는 막는다 */ }
    })).then(() => { if (!stale) setImages(loaded); });
    return () => { stale = true; };
  }, [sources]);
  const missing = !!images && sources.split('\n').filter(Boolean).some((src) => !images.has(src));

  const input = x && d.poster ? inputOf(d, t, template, size, show) : null;
  const preview = usePoster(input, PREVIEW_PX, images);
  const can = !!d.link && preview.ready && !busy && !missing;
  const { w, h } = POSTER_SIZES[size];

  const save = async (type: 'png' | 'pdf') => {
    setBusy(true);
    try {
      const { canvas, ops } = await drawPoster(input!, null, images!);
      const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), type === 'png' ? 'image/png' : 'image/jpeg', POSTER_JPEG_QUALITY));
      const name = `lefa-poster-${d.link!.text.split('/').pop()}-${size}-${w}x${h}mm.${type}`;
      download(type === 'png' ? blob : new Blob([await posterPdf(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height, w, h, ops)], { type: 'application/pdf' }), name);
      canvas.width = canvas.height = 0; // iOS는 지운 canvas의 메모리를 바로 돌려주지 않는다
    } catch { toast({ title: t('Couldn’t make the file. Try again.'), tone: 'danger' }); } finally { setBusy(false); }
  };

  return (
    <div className="lf-qrl lf-poster">
      <header className="lf-qrl__head">
        <Link href={STUDIO_PORTFOLIO_PATH} className="lf-qrl__back lf-iconlink" aria-label={t('Close')}><X size={20} /></Link>
        <div className="lf-grow">
          <h1><span className="lf-qrl__wide">{t('Make exhibition prints')}</span><span className="lf-qrl__narrow">{t('Exhibition poster')}</span></h1>
          <p className="lf-qrl__wide lf-muted">{t('Put it up at the entrance. Scanning the QR code opens the exhibition page.')}</p>
        </div>
        <Link href={STUDIO_PORTFOLIO_PATH} className="lf-qrl__close lf-iconlink" aria-label={t('Close')}><X size={20} /></Link>
      </header>

      <div className="lf-qrl__body">
        <div className="lf-qrl__kind">
          <span className="lf-qrl__legend" aria-hidden>{t.ctx('Type', 'label')}</span>
          <KindTabs kind="poster" id={x?.id} />
        </div>

        <figure className="lf-qrl__preview">
          <div className="lf-qrl__stage">
            {input ? <canvas ref={preview.ref} role="img" data-ready={preview.ready || undefined} data-url={d.link?.url} data-template={template}
              style={{ aspectRatio: `${w} / ${h}` }} aria-label={t('Poster preview: {title}', { title: x!.title })} />
              : <p className="lf-muted">{t('You have no public exhibition pages yet.')}</p>}
          </div>
          {input && <figcaption className="lf-caption lf-qrl__wide">{t('{size} preview · No text or QR code within 10mm of the edges', { size: size.toUpperCase() })}</figcaption>}
        </figure>

        <div className="lf-qrl__controls">
          {d.targets.length > 0 && (
            <div className="lf-poster__target">
              <span className="lf-qrl__legend" aria-hidden>{t('Exhibition')}</span>
              <NativeSelect aria-label={t('Exhibition')} value={x?.id ?? ''} onChange={(e) => router.push(`/studio/portfolio/labels?kind=poster&id=${e.currentTarget.value}`)}>
                {!x && <option value="">{t('Choose')}</option>}
                {d.targets.map((r) => <option key={r.id} value={r.id}>{r.open ? r.title : t('{title} (not public)', { title: r.title })}</option>)}
              </NativeSelect>
            </div>
          )}
          {input && (
            <>
              <div className="lf-poster__size">
                <span className="lf-qrl__legend" aria-hidden>{t('Print size')}</span>
                <SegmentedControl aria-label={t('Print size')} value={size} onValueChange={(v) => setSize(v as PosterSize)}
                  options={(['a3', 'a2'] as const).map((v) => ({ value: v, label: <>{v.toUpperCase()}<span className="lf-qrl__wide"> · {POSTER_SIZES[v].w}×{POSTER_SIZES[v].h}mm</span></> }))} />
              </div>
              <fieldset className="lf-poster__templates">
                <legend className="lf-qrl__legend">{t.ctx('Layout', 'label')}</legend>
                <div className="lf-poster__cards">
                  {POSTER_TEMPLATES.map((v) => (
                    <label key={v} className="lf-poster__card" data-on={template === v || undefined} data-off={(!hasPhoto && v !== 'text') || undefined}>
                      <input type="radio" name="poster-template" className="lf-sr-only" value={v} checked={template === v} disabled={!hasPhoto && v !== 'text'} onChange={() => setTemplate(v)} />
                      <Thumb input={{ ...input, template: v }} images={images} />
                      <b>{template === v && <Check size={16} aria-hidden />}{t(TEMPLATE[v].name)}</b>
                      <span>{t(TEMPLATE[v].note)}</span>
                    </label>
                  ))}
                </div>
                {!hasPhoto && <p className="lf-caption">{t('The photo layouts need a public work with a photo in this exhibition.')}</p>}
              </fieldset>
              <fieldset className="lf-qrl__checks">
                <legend className="lf-qrl__legend">{t('What to include')}</legend>
                <div className="lf-poster__checks">
                  <Checkbox label={t('Place and dates')} checked={show.when} onChange={(e) => setShow({ ...show, when: e.currentTarget.checked })} />
                  {/* 짧은 소개는 큰 사진 양식에만 자리가 있다 */}
                  {template === 'photo' && <Checkbox label={t('Short introduction')} checked={show.intro} onChange={(e) => setShow({ ...show, intro: e.currentTarget.checked })} />}
                  <Checkbox label={t('Short address')} checked={show.address} onChange={(e) => setShow({ ...show, address: e.currentTarget.checked })} />
                </div>
              </fieldset>
            </>
          )}
        </div>

        <div className="lf-poster__status">
          {d.link && (
            <div className="lf-qrl__status" role="status">
              <CircleCheck size={20} aria-hidden />
              <p><b>{t('Opens without signing in')}</b><span>{t('The exhibition is public.')}</span></p>
            </div>
          )}
          {x && !x.open && <Alert tone="warning" title={t('Not open to visitors yet')}>{t('Make the exhibition page public to get its QR code.')}</Alert>}
          {x?.open && !d.link && <Alert tone="danger" title={t('Couldn’t make the file. Try again.')}>{null}</Alert>}
          {missing && <Alert tone="danger" title={t('Couldn’t load a photo. Reload the page and try again.')}>{null}</Alert>}
        </div>
      </div>

      {d.link && (
        <footer className="lf-qrl__foot">
          <div className="lf-qrl__extra">
            <a className="ult-button" data-variant="ghost" data-size="md" href={d.link.url} target="_blank" rel="noopener">
              <span className="ult-button__icon" aria-hidden><Smartphone size={16} /></span>
              <span className="ult-button__label">{t('Test on your phone')}</span>
            </a>
          </div>
          <div className="lf-qrl__files">
            <Button variant="secondary" leadingIcon={<ImageIcon size={16} />} disabled={!can} onClick={() => void save('png')}>{t.ctx('Download PNG', 'label')}</Button>
            <Button leadingIcon={<FileDown size={16} />} disabled={!can} onClick={() => void save('pdf')}>{t.ctx('Download PDF', 'label')}</Button>
          </div>
        </footer>
      )}
    </div>
  );
}
