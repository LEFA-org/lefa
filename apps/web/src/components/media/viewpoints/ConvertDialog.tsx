// 다른 형식 만들기 (시안 02 · M02): 만들 형식 · 화면 비율 · 가져올 장면 → 새 작업. 원본은 그대로.
// 웹 투어는 새 작업을 만들지 않는다: 이 작업의 포인트 전부를 작품에 잇고(공개하지 않는다) 게시 전 미리보기로 간다
import { Globe, Image, Images, TriangleAlert, Video } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { NativeSelect } from 'ultima-ds';
import { Button, Checkbox, Dialog, Radio, SegmentedControl } from '@/ui';
import { copyMediaViewpoints } from '@/actions/media-viewpoints';
import { linkTour } from '@/actions/web-tours';
import Link from '@/components/Link';
import type { Shell } from '@/components/media/editor-shell/useShell';
import { useRouter } from '@/lib/navigation';
import { cropRect, fitNote, invalidViewpointIds, isPhotoViewpoint, ratioOf, viewpointsOf, wholeNote, type MediaAspect } from '@api/lib/media-scene';
import { CropThumb, newPointId, type Dims } from './shared';

type Format = 'video' | 'web' | 'photo' | 'card-news';
const FORMATS: { id: Format; label: string; note: string; icon: ReactNode }[] = [
  { id: 'video', label: 'Video', note: 'Zooms into each point in turn', icon: <Video size={20} aria-hidden /> },
  { id: 'web', label: 'Web tour', note: 'People tap through it on the work page', icon: <Globe size={20} aria-hidden /> },
  { id: 'photo', label: 'Photo', note: 'One point as one picture', icon: <Image size={20} aria-hidden /> },
  { id: 'card-news', label: 'Card news', note: 'In another shape, such as 1:1', icon: <Images size={20} aria-hidden /> },
];
const WHOLE_ID = 'whole';
/** 고르는 순서(시안 02) */
const SHAPES: MediaAspect[] = ['9:16', '16:9', '4:5', '1:1'];

export function ConvertDialog({ sh, ratio, dims, initial = 'video', onClose }: { sh: Shell; /** 지금 화면에서 영역을 보는 비율 */ ratio: number; dims: Record<string, Dims>; initial?: Format; onClose: () => void }) {
  const { t, s, d: data, ed, p, files, title, phone } = sh; const router = useRouter();
  const invalid = new Set(invalidViewpointIds(s));
  const points = viewpointsOf(s).map((v, i) => ({ v, n: i + 1 })).flatMap(({ v, n }) => (isPhotoViewpoint(v) && !invalid.has(v.id) ? [{ v, n }] : []));
  const [format, setFormat] = useState<Format>(initial);
  const web = format === 'web';
  const [work, setWork] = useState(data.works[0]?.id ?? '');
  const target = p.work?.id ?? work;
  const cardDefault: MediaAspect = s.viewpointFormat === 'card-news' && s.aspect === '4:5' ? '1:1' : '4:5';
  const [shape, setShape] = useState<Record<'video' | 'photo' | 'card-news', MediaAspect>>({ video: '9:16', photo: '4:5', 'card-news': cardDefault });
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [one, setOne] = useState<string>(points[0]?.v.id ?? WHOLE_ID);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const requests = useRef(new Map<string, string>());

  const key = format === 'web' ? 'video' : format;
  const aspect = shape[key];
  const shapes = format === 'card-news' ? (['4:5', '1:1'] as const) : SHAPES;
  const picked = (id: string) => (web || (format === 'photo' ? one === id : !off.has(id)));
  const toggle = (id: string, on: boolean) => {
    if (format === 'photo') { if (on) setOne(id); return; }
    setOff((v) => { const n = new Set(v); if (on) n.delete(id); else n.add(id); return n; });
  };
  const ids = points.filter((x) => picked(x.v.id)).map((x) => x.v.id);
  const whole = picked(WHOLE_ID);
  const count = ids.length + (whole ? 1 : 0);
  const ready = format === 'photo' ? whole || ids.length === 1 : ids.length > 0 && (!web || !!target);

  const make = async () => {
    setBusy(true); setError('');
    if (!(await ed.flush())) { setBusy(false); setError(t('Save your changes first, then try again.')); return; }
    if (format === 'web') {
      const linked = await linkTour(p.id, target).catch(() => null);
      if (linked && 'ok' in linked) { router.push(`/studio/projects/${linked.workId}/tour`); return; }
      setBusy(false); setError(t(linked?.error ?? 'Something went wrong. Try again.'));
      return;
    }
    const pointIds = format === 'photo' && whole ? [] : ids;
    // 같은 내용으로 두 번 누르면 같은 요청 — 새 작업은 하나
    const same = `${format}:${aspect}:${whole}:${ed.revisionNow()}:${pointIds.join(',')}`;
    const requestId = requests.current.get(same) ?? newPointId(); requests.current.set(same, requestId);
    const label = FORMATS.find((f) => f.id === format)!.label;
    const r = await copyMediaViewpoints(p.id, { format, pointIds, requestId, aspect, includeWhole: whole, title: `${title.slice(0, 90)} · ${t(label)}` }).catch(() => null);
    if (r && 'ok' in r) { onClose(); router.push(`/studio/media/projects/${r.id}/edit`); return; }
    setBusy(false); setError(t(r?.error ?? 'Something went wrong. Try again.'));
  };

  const wholePhoto = points[0]?.v.source.fileId ?? '';
  const wholeText = () => {
    const d = dims[wholePhoto];
    if (!whole) return t('Left out this time');
    if (!d) return '';
    const n = wholeNote(d, ratioOf(aspect));
    return n === 'topbottom' ? t('There will be space above and below') : n === 'sides' ? t('There will be space on both sides') : t('It fills the frame');
  };
  const pointText = (x: (typeof points)[number]) => {
    const d = dims[x.v.source.fileId];
    if (!picked(x.v.id)) return { text: t('Left out this time'), warn: false };
    if (x.v.source.whole) return { text: phone ? t('Nothing is cut off') : t('Nothing is cut off at {ratio}', { ratio: aspect }), warn: false };
    if (!d) return { text: '', warn: false };
    const n = fitNote(d, ratio, format === 'card-news' ? (aspect === '1:1' ? 4 / 3 : 1) : ratioOf(aspect), x.v.source);
    // 폰은 비율이 바로 위에 보여서 짧게 쓴다 (M02)
    if (n === 'sides') return { text: phone ? t('The sides are cut off') : t('The sides are cut off at {ratio}', { ratio: aspect }), warn: true };
    if (n === 'topbottom') return { text: phone ? t('The top and bottom are cut off') : t('The top and bottom are cut off at {ratio}', { ratio: aspect }), warn: true };
    return { text: phone ? t('Nothing is cut off') : t('Nothing is cut off at {ratio}', { ratio: aspect }), warn: false };
  };

  const rows = [
    { id: WHOLE_ID, name: t('Whole view'), note: web ? t('Always the first screen') : wholeText(), warn: false, url: files[wholePhoto]?.url, region: null },
    ...points.map((x) => {
      const note = web ? { text: x.v.description, warn: false } : pointText(x); const d = dims[x.v.source.fileId];
      return { id: x.v.id, name: `${x.n}. ${x.v.title || t('Viewing point {n}', { n: x.n })}`, note: note.text, warn: note.warn, url: files[x.v.source.fileId]?.url, region: d && !x.v.source.whole ? cropRect(d, ratio, x.v.source) : null };
    }),
  ];
  const action = format === 'video' ? t('Make a video draft') : format === 'photo' ? t('Make a photo draft') : format === 'card-news' ? t('Make a card news draft') : t('Make a web tour');

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('Make another format from this')} closeLabel={t('Close')} className="lf-vp-dialog lf-vp-dialog--convert"
      description={web ? t('The tour takes what’s saved now. Later changes show only after you publish again.') : s.viewpointFormat === 'card-news' && !phone ? t('Copies what’s saved now. Editing the new project doesn’t change this card news.') : t('Copies what’s saved now. The original stays as it is.')}
      footer={<>
        <span className="lf-caption lf-vp-footnote">{web ? t('Adding a tour doesn’t publish anything. You preview it first.') : t('Check the framing of each scene after it’s made.')}</span>
        {!phone && <Button variant="secondary" size="md" onClick={onClose}>{t('Cancel')}</Button>}
        <Button variant="primary" size={phone ? 'lg' : 'md'} disabled={busy || !ready} onClick={() => void make()} data-testid="vp-convert-go">{action}</Button>
      </>}>
      <div className="lf-vp-convert" data-testid="vp-convert">
        <div className="lf-vp-sec">
          {phone ? (
            <SegmentedControl<Format> aria-label={t('Format to make')} size="md" fullWidth value={format} onValueChange={setFormat} options={FORMATS.map((f) => ({ value: f.id, label: t(f.label) }))} />
          ) : (
            <fieldset className="lf-vp-formats">
              <legend className="lf-mi-label">{t('Format to make')}</legend>
              {FORMATS.map((f) => (
                <Radio key={f.id} name="vp-format" className="lf-vp-format" data-testid={`vp-format-${f.id}`} checked={format === f.id} onChange={() => setFormat(f.id)}
                  label={<span className="lf-vp-format__text">{f.icon}<span><b>{t(f.label)}</b><span className="lf-caption">{t(f.note)}</span></span></span>} />
              ))}
            </fieldset>
          )}
          {web && !p.work && (data.works.length ? (
            <>
              <label className="lf-mi-label" htmlFor="vp-tour-work">{t('Work for the web tour')}</label>
              <NativeSelect id="vp-tour-work" data-testid="vp-tour-work" value={work} onChange={(e) => setWork(e.currentTarget.value)}>{data.works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</NativeSelect>
            </>
          ) : (
            <p className="lf-caption">{t('Make a work in Studio first, then add the tour to it.')} <Link href="/studio/projects" className="lf-link">{t('Works')}</Link></p>
          ))}
          {!web && (
            <>
              {!phone && <span className="lf-mi-label">{t('Aspect ratio')}</span>}
              <SegmentedControl<string> aria-label={t('Aspect ratio')} size="md" fullWidth value={aspect} options={shapes.map((a) => ({ value: a, label: a }))} onValueChange={(a) => setShape((v) => ({ ...v, [key]: a as MediaAspect }))} />
            </>
          )}
        </div>
        <div className="lf-vp-sec">
          {!phone && <span className="lf-mi-label" data-testid="vp-convert-count">{web ? t('Every point goes in, in this order') : t('Scenes to bring · {n} selected', { n: count })}</span>}
          <ul className="lf-vp-picks">
            {rows.map((r, i) => (
              <li key={r.id} className="lf-vp-pick" data-off={!picked(r.id) || undefined} data-testid={`vp-pick-${i}`}>
                <Checkbox label={<span className="lf-vp-pick__text"><CropThumb url={r.url} region={r.region} /><span><b>{r.name}</b><span className="lf-caption">{r.note}</span></span></span>}
                  checked={picked(r.id)} disabled={web} onChange={(e) => toggle(r.id, e.currentTarget.checked)} />
                {r.warn && <TriangleAlert size={18} aria-hidden className="lf-vp-pick__warn" />}
              </li>
            ))}
          </ul>
          {error && <p className="lf-caption lf-vp-warn" role="alert">{error}</p>}
        </div>
      </div>
    </Dialog>
  );
}
