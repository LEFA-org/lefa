// QR 라벨 · 작가 카드 (/studio/portfolio/labels, CREATOR_SPACE_ENABLED). 미리보기 · PNG · PDF · 인쇄는 lib/qr-label의 같은 배치를 그린 canvas 하나에서 나온다.
// 전부 브라우저에서 만든다 — 서버에는 아무것도 올리지 않는다
import { ArrowLeft, CircleCheck, ExternalLink, FileDown, Image as ImageIcon, Printer, Smartphone, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLoaderData } from 'react-router';
import { Alert, Button, Checkbox, NativeSelect, SegmentedControl, useToast } from 'ultima-ds';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { STUDIO_PORTFOLIO_PATH } from '@/lib/paths';
import { LABEL_DPI, LABEL_SIZES, labelPdf, layoutLabel, mmToPx, qrMatrix, type LabelFormat, type LabelInput, type Measure, type Weight } from '@/lib/qr-label';
import type { load } from '@api/loaders/studio-portfolio-labels';
import '@/styles/qr-labels.css';

export const clientLoader = apiClientLoader<typeof load>('studio-portfolio-labels');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('QR labels');

type Data = Awaited<ReturnType<typeof load>>;
type Kind = Data['kind'];

const TAB: Record<Kind, string> = { project: 'Work label', profile: 'Creator card', exhibition: 'Exhibition label', series: 'Series label' };
const PICK: Record<Exclude<Kind, 'profile'>, string> = { project: 'Work', exhibition: 'Exhibition', series: 'Series' };
const OPEN_NOTE: Record<Kind, string> = { project: 'Your work and gallery are public.', profile: 'Your gallery is public.', exhibition: 'The exhibition is public.', series: 'The series is public.' };
const CLOSED_NOTE: Record<Kind, string> = {
  project: 'Make the work public to get its QR code.', profile: 'Choose a handle to get your gallery’s QR code.',
  exhibition: 'Make the exhibition page public to get its QR code.', series: 'Make the series public to get its QR code.',
};
const EMPTY: Record<Kind, string> = { project: 'You have no public works yet.', profile: 'Choose a handle to get your gallery’s QR code.', exhibition: 'You have no public exhibition pages yet.', series: 'You have no public series yet.' };
const SIZE_LABEL: Record<LabelFormat, string> = { label: '100×70mm', a6: 'A6', a5: 'A5', card: '90×55mm' };

/** 데스크톱 · 휴대폰의 글이 다른 자리 (CSS가 하나만 보인다) */
const both = (wide: string, narrow: string) => <><span className="lf-qrl__wide">{wide}</span><span className="lf-qrl__narrow">{narrow}</span></>;

/** 글 · 주소 줄 (화면 언어로) */
function inputOf(d: Data, t: T, format: LabelFormat, showBlurb: boolean, showAddress: boolean): LabelInput {
  const x = d.selected!;
  const day = (iso: string) => t.date(`${iso}T00:00:00`, { year: 'numeric', month: 'short', day: 'numeric' });
  const meta = d.kind === 'project' ? [d.name, x.year, x.physical ? t('Physical build') : null]
    : d.kind === 'exhibition' ? [d.name, x.starts && (x.ends && x.ends !== x.starts ? `${day(x.starts)} – ${day(x.ends)}` : day(x.starts)), x.venue]
      : d.kind === 'series' ? [d.name, t.ctx('Series', 'label')] : [];
  return {
    format, title: x.title, meta: meta.filter(Boolean).join(' · '), blurb: showBlurb ? x.blurb : '',
    caption: d.kind === 'profile' ? t('Creator gallery') : undefined,
    address: showAddress ? d.link?.text : undefined, url: d.link?.url ?? null,
  };
}

/** 배치를 canvas에 그린다 (LABEL_DPI — 내려받는 크기 그대로, 화면에는 CSS로 줄여 보인다). 글꼴은 앱의 것, 쓰는 글자를 먼저 불러온다 */
async function drawLabel(canvas: HTMLCanvasElement, input: LabelInput) {
  const family = getComputedStyle(document.body).fontFamily;
  const letters = `${input.title}${input.meta ?? ''}${input.blurb ?? ''}${input.caption ?? ''}${input.address ?? ''}…`;
  await Promise.all([400, 700].map((w) => document.fonts.load(`${w} 40px ${family}`, letters).catch(() => [])));
  const g = canvas.getContext('2d')!;
  const font = (px: number, weight: Weight) => `${weight} ${px}px ${family}`;
  const measure: Measure = (text, size, weight) => { g.font = font(100, weight); return (g.measureText(text).width / 100) * size; };
  const { w, h, ops } = layoutLabel(input, measure);
  canvas.width = mmToPx(w); canvas.height = mmToPx(h);
  const px = (mm: number) => (mm / 25.4) * LABEL_DPI;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height);
  for (const op of ops) {
    if (op.kind === 'text') { g.font = font(px(op.size), op.weight); g.fillStyle = op.color; g.fillText(op.text, px(op.x), px(op.y)); }
    else if (op.kind === 'box') { g.strokeStyle = '#bbbbbb'; g.lineWidth = px(0.3); g.setLineDash([px(1.5), px(1)]); g.strokeRect(px(op.x), px(op.y), px(op.size), px(op.size)); g.setLineDash([]); }
    else {
      const matrix = qrMatrix(op.url), n = matrix.length;
      // 칸 경계를 정수 픽셀에 맞춘다 (틈 · 번짐 없이)
      const at = (start: number, i: number) => Math.round(px(start + (op.size * i) / n));
      g.fillStyle = '#000000';
      matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) g.fillRect(at(op.x, c), at(op.y, r), at(op.x, c + 1) - at(op.x, c), at(op.y, r + 1) - at(op.y, r)); }));
    }
  }
}

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export default function StudioLabels() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const card = d.kind === 'profile';
  const [size, setSize] = useState<Exclude<LabelFormat, 'card'>>('label');
  const [showBlurb, setShowBlurb] = useState(true);
  const [showAddress, setShowAddress] = useState(true);
  const [ready, setReady] = useState(false);
  const [print, setPrint] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const format: LabelFormat = card ? 'card' : size;
  const { w, h } = LABEL_SIZES[format];
  const x = d.selected;
  const can = !!d.link && ready;
  const go = (kind: Kind, id?: string) => router.push(`/studio/portfolio/labels?kind=${kind}${id ? `&id=${id}` : ''}`);

  useEffect(() => {
    setReady(false);
    if (!x || !canvas.current) return;
    let stale = false;
    // 따로 그린 뒤 옮긴다 — 빨리 바꿔도 앞의 그리기가 뒤를 덮지 않게
    const next = document.createElement('canvas');
    void drawLabel(next, inputOf(d, t, format, showBlurb, showAddress)).then(() => {
      const c = canvas.current;
      if (stale || !c) return;
      c.width = next.width; c.height = next.height; c.getContext('2d')!.drawImage(next, 0, 0);
      setReady(true);
    });
    return () => { stale = true; };
  }, [d, t.locale, format, showBlurb, showAddress]); // eslint-disable-line react-hooks/exhaustive-deps

  const fileName = () => `lefa-${d.kind === 'profile' ? 'card' : 'label'}-${d.link!.text.split('/').pop()}-${w}x${h}mm`;
  const png = () => canvas.current!.toBlob((b) => (b ? save(b, `${fileName()}.png`) : toast({ title: t('Couldn’t make the file. Try again.'), tone: 'danger' })), 'image/png');
  const pdf = async () => {
    try {
      const c = canvas.current!;
      const rgba = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      const rgb = new Uint8Array(c.width * c.height * 3);
      for (let i = 0, j = 0; i < rgba.length; i += 4) { rgb[j++] = rgba[i]!; rgb[j++] = rgba[i + 1]!; rgb[j++] = rgba[i + 2]!; }
      save(new Blob([await labelPdf(rgb, c.width, c.height, w, h)], { type: 'application/pdf' }), `${fileName()}.pdf`);
    } catch { toast({ title: t('Couldn’t make the file. Try again.'), tone: 'danger' }); }
  };
  const printed = useCallback(() => { window.addEventListener('afterprint', () => setPrint(null), { once: true }); window.print(); }, []);

  const tabs: Kind[] = d.kind === 'project' || d.kind === 'profile' ? ['project', 'profile'] : ['project', 'profile', d.kind];
  const picked = d.targets.find((r) => r.id === x?.id);

  return (
    <div className="lf-qrl">
      <header className="lf-qrl__head">
        <Link href={STUDIO_PORTFOLIO_PATH} className="lf-qrl__back lf-iconlink" aria-label={t('Back to Portfolio')}><ArrowLeft size={20} /></Link>
        <div className="lf-grow">
          <h1><span className="lf-qrl__wide">{t('Make a QR label')}</span><span className="lf-qrl__narrow">{t('QR label')}</span></h1>
          <p className="lf-qrl__wide lf-muted">{t('Put it next to a work or hand it out as a card. The QR code keeps working when you change a title or your name.')}</p>
        </div>
        <Link href={STUDIO_PORTFOLIO_PATH} className="lf-qrl__close lf-iconlink" aria-label={t('Close')}><X size={20} /></Link>
      </header>

      <div className="lf-qrl__body">
        <div className="lf-qrl__kind">
          <span className="lf-qrl__legend lf-qrl__wide" aria-hidden>{t.ctx('Type', 'label')}</span>
          <SegmentedControl aria-label={t.ctx('Type', 'label')} value={d.kind} onValueChange={(k) => go(k as Kind)} options={tabs.map((k) => ({ value: k, label: t(TAB[k]) }))} />
        </div>

        <figure className="lf-qrl__preview">
          <div className="lf-qrl__stage">
            {x ? <canvas ref={canvas} role="img" data-ready={ready || undefined} data-url={d.link?.url} style={{ aspectRatio: `${w} / ${h}` }}
              aria-label={t('Label preview: {title}', { title: x.title })} />
              : <p className="lf-muted">{t(EMPTY[d.kind])}</p>}
          </div>
          {x && <figcaption className="lf-caption">{t('Actual size {size}', { size: `${w}×${h}mm` })}<span className="lf-qrl__wide"> · {t('Trim margins are included')}</span></figcaption>}
        </figure>

        <div className="lf-qrl__controls">
          {d.kind !== 'profile' && d.targets.length > 0 && (
            <div>
              <span className="lf-qrl__legend" aria-hidden>{t(PICK[d.kind])}</span>
              <div className="lf-qrl__pick">
                {picked?.coverUrl && <img src={picked.coverUrl} alt="" />}
                <NativeSelect aria-label={t(PICK[d.kind])} value={x?.id ?? ''} onChange={(e) => go(d.kind, e.currentTarget.value)}>
                  {!x && <option value="">{t('Choose')}</option>}
                  {d.targets.map((r) => <option key={r.id} value={r.id}>{r.open ? r.title : t('{title} (not public)', { title: r.title })}</option>)}
                </NativeSelect>
              </div>
            </div>
          )}
          {!card && x && (
            <div>
              <span className="lf-qrl__legend" aria-hidden>{t('Print size')}</span>
              <SegmentedControl aria-label={t('Print size')} value={size} onValueChange={(v) => setSize(v as typeof size)}
                options={(['label', 'a6', 'a5'] as const).map((v) => ({ value: v, label: SIZE_LABEL[v] }))} />
            </div>
          )}
          {x && (
            <fieldset className="lf-qrl__checks">
              <legend className="lf-qrl__legend">{t('What to include')}</legend>
              {/* 시안: 데스크톱은 "넣을 내용" 아래 이름만, 휴대폰은 제목 없이 "… 넣기" */}
              <Checkbox label={card ? both(t('One-line introduction'), t('Include a one-line introduction')) : both(t('Short introduction'), t('Include a short introduction'))} checked={showBlurb} onChange={(e) => setShowBlurb(e.currentTarget.checked)} />
              <Checkbox label={both(t('Short address'), t('Include the short address'))} checked={showAddress} onChange={(e) => setShowAddress(e.currentTarget.checked)} />
            </fieldset>
          )}
          {d.link && (
            <div className="lf-qrl__status" role="status">
              <CircleCheck size={20} aria-hidden />
              <p><b>{t('Opens without signing in')}</b><span>{both(t(OPEN_NOTE[d.kind]), t('Scan it with another phone once before you print.'))}</span></p>
            </div>
          )}
          {x && !x.open && <Alert tone="warning" title={t('Not open to visitors yet')}>{t(CLOSED_NOTE[d.kind])}</Alert>}
          {x?.open && !d.link && <Alert tone="danger" title={t('Couldn’t make the file. Try again.')}>{null}</Alert>}
        </div>
      </div>

      {d.link && (
        <footer className="lf-qrl__foot">
          <div className="lf-qrl__extra">
            <a className="ult-button" data-variant="ghost" data-size="md" href={d.link.url} target="_blank" rel="noopener">
              <span className="ult-button__icon" aria-hidden><Smartphone size={16} className="lf-qrl__wide" /><ExternalLink size={16} className="lf-qrl__narrow" /></span>
              <span className="ult-button__label">{both(t('Test on your phone'), t('Open as a test'))}</span>
            </a>
            <Button variant="ghost" leadingIcon={<Printer size={16} />} disabled={!can} onClick={() => setPrint(canvas.current!.toDataURL('image/png'))}>{t('Print')}</Button>
          </div>
          <div className="lf-qrl__files">
            <Button variant="secondary" leadingIcon={<ImageIcon size={16} />} disabled={!can} onClick={png}>{t.ctx('Download PNG', 'label')}</Button>
            <Button leadingIcon={<FileDown size={16} />} disabled={!can} onClick={() => void pdf()}>{t.ctx('Download PDF', 'label')}</Button>
          </div>
        </footer>
      )}

      {print && createPortal(
        <div className="lf-qrl-print">
          <style>{`@page { size: ${w}mm ${h}mm; margin: 0; }`}</style>
          <img src={print} alt="" style={{ width: `${w}mm`, height: `${h}mm` }} onLoad={printed} />
        </div>, document.body)}
    </div>
  );
}
