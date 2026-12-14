// Photo carousel의 끝 화면 (실물 창작자 P3 · D18 C3 · CM2): "Your slides are ready" 아래 `Download all (.zip)`(폰에서 파일 공유가 되면 `Share slides`가 먼저) + 슬라이드별 받기.
// 파일은 모두 이 기기 안에 있다 (서버에 올리지 않는다 — Share link · Save to my account 없음). zip을 만들지 못했으면 이유 한 줄과 낱장 받기만
import { Archive, Download, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, IconButton, useToast } from '@/ui';
import { mediaDownloaded } from '@/actions/media';
import { useT } from '@/lib/i18n';
import { canShareFiles, shareSlides, slideFileName, zipFileName } from '@/lib/media/carousel';
import { saveFile } from '@/lib/media/store';
import { usePhone } from '@/lib/media/use-phone';
import '@/styles/media-physical-p3.css';

export type CarouselFiles = { slides: { blob: Blob; url: string }[]; zip: Blob | null; zipFailed: boolean };

export function CarouselResult({ jobId, files, title, aspect, format, names, panel }: { jobId: string; files: CarouselFiles; title: string; aspect: string; format: string; names: string[]; panel: boolean }) {
  const t = useT(); const { toast } = useToast(); const phone = usePhone();
  const n = files.slides.length;
  const fileNames = useMemo(() => files.slides.map((_, i) => slideFileName(title, aspect, i, n, format)), [files.slides, title, aspect, n, format]);
  const type = format === 'png' ? 'image/png' : 'image/jpeg';
  const shareFiles = useMemo(() => files.slides.map((s, i) => new File([s.blob], fileNames[i]!, { type })), [files.slides, fileNames, type]);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setCanShare(phone && canShareFiles(shareFiles)); }, [phone, shareFiles]);
  const note = () => void mediaDownloaded(jobId);
  const zip = () => { if (files.zip) { saveFile(files.zip, zipFileName(title, aspect)); note(); } };
  const share = async () => {
    const r = await shareSlides(shareFiles, title);
    if (r === 'failed') toast({ title: t('Couldn’t open the share sheet. Download the slides instead.'), tone: 'danger' });
    else if (r === 'shared') note();
  };
  const sizeBtn = panel ? 'lg' as const : 'md' as const;
  const zipBtn = files.zip ? (
    <Button variant={canShare ? 'secondary' : 'primary'} size={sizeBtn} fullWidth={panel} className="lf-p3-zip" leadingIcon={<Archive size={16} />} onClick={zip} data-testid="carousel-zip">{t('Download all (.zip)')}</Button>
  ) : null;
  return (
    <div className="lf-stack" style={{ gap: 12 }} data-testid="carousel-result">
      {canShare && <>
        <Button variant="primary" size={sizeBtn} fullWidth className="lf-p3-zip" leadingIcon={<Share2 size={16} />} onClick={() => void share()} data-testid="carousel-share">{t('Share slides')}</Button>
        <p className="lf-caption">{t('Share opens your phone’s share sheet. There you can save them to Photos.')}</p>
      </>}
      {zipBtn}
      {files.zipFailed && (
        <Alert tone="warning" title={t('This browser can’t make a .zip file')} data-testid="carousel-no-zip">{t('Save the slides one by one instead.')}</Alert>
      )}
      <section className="lf-stack" style={{ gap: 4 }} aria-labelledby="carousel-slides">
        <div className="lf-row lf-row--wrap" style={{ justifyContent: 'space-between' }}>
          <b id="carousel-slides">{t('Slides')}</b>
          <span className="lf-caption">{t('Or save them one by one')}</span>
        </div>
        <ol className="lf-p3-slides" data-testid="carousel-slides">
          {files.slides.map((s, i) => (
            <li key={i} className="lf-p3-slide" data-testid="carousel-slide">
              <span className="lf-p3-slide__img" aria-hidden><img src={s.url} alt="" /></span>
              <span className="lf-p3-slide__name"><b>{t('Slide {n}', { n: i + 1 })}</b><span className="lf-caption">{names[i] ?? ''}</span></span>
              <IconButton variant="ghost" size="lg" aria-label={t('Download slide {n}', { n: i + 1 })} icon={<Download size={16} />} data-testid="carousel-slide-download"
                onClick={() => { saveFile(s.blob, fileNames[i]!); note(); }} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
