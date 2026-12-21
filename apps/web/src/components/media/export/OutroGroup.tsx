// 내보내기 패널의 "Ending" 묶음 (FT-MI-O1 · O1b · O1c · OM1): 영상 품질 · fps 아래. ☑ "Made with LEFA" 엔딩 넣기(기본 켬) · ☐ 내 로고 넣기(브랜드 프리셋의 로고가 있을 때만),
// 오른쪽에 서버가 얼릴 카드와 같은 정지 그림 (withOutro → paintStill). 길이가 영상 한도 − 3초(outroMaxBodySeconds)를 넘거나 장면이 가득이면 두 옵션을 끄고 이유 한 줄 (오류 줄이 아니다 — 끄면 옛 엔딩 카드로 그대로 내보낸다)
import { useEffect, useMemo, useRef, type ElementType } from 'react';
import { Checkbox } from '@/ui';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { paintOutroStill } from '@/lib/media/outro-still';
import { MEDIA_CONFIG, type MediaAspect } from '@api/lib/media-config';
import type { ExportAsset } from '@api/lib/media-export-jobs';
import { OUTRO_CONFIG } from '@api/lib/media-outro-config';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import { outroOptsOf, withOutro, type OutroFit } from '@api/lib/media-scene/outro';

type Src = Parameters<typeof outroOptsOf>[0];
type Props = {
  H: ElementType; snap: ProjectSnapshot; src: Src; assets: ExportAsset[]; aspect: MediaAspect;
  /** 엔딩 옵션이 실제로 켜져 있나(길이가 맞을 때만) · 내 로고 · 쓸 수 있는 내 로고 파일 id (브랜드 프리셋의 로고, 없으면 null) · 한도 판단 */
  /** 루프 템플릿(Infinite Loop): 엔딩이 기본 꺼짐 · 켜면 끝이 처음으로 이어지지 않는다는 경고 */
  loop?: boolean;
  lefa: boolean; logo: boolean; logoId: string | null; fit: OutroFit;
  onLefa: (v: boolean) => void; onLogo: (v: boolean) => void;
};

/** 정지 그림을 보이는 크기 (긴 변 128px, 비율대로) */
const STILL_LONG = 128;
const stillSize = (a: MediaAspect) => { const [w, h] = MEDIA_CONFIG.image.size[a]; const k = STILL_LONG / Math.max(w, h); return { w: Math.round(w * k), h: Math.round(h * k) }; };

export function OutroGroup({ H, snap, src, assets, aspect, loop, lefa, logo, logoId, fit, onLefa, onLogo }: Props) {
  const t = useT();
  const off = !fit.ok;
  // 카드 그림: 옵션이 꺼져 있어도 어떤 카드가 붙는지 보여 준다 (흐리게). 한도 때문에 못 붙이면 그림이 없다
  const card = useMemo(() => {
    if (!fit.ok) return null;
    const r = withOutro(snap, outroOptsOf(src, { lefa: true, logoAssetId: logo ? logoId : null }));
    return 'error' in r ? null : r;
  }, [fit.ok, snap, src, logo, logoId]);
  const note = !fit.ok
    ? fit.reason === 'too-long' ? t('This video is too long for the ending. Shorten it by {n} s to use it.', { n: fit.overSeconds }) : t('This video has the most scenes allowed, so there’s no room for the ending.')
    : loop && !lefa ? t('Loops start with the ending off. With an ending, the end no longer leads into the start.')
    : !logoId ? t('Add a logo in Saved kits to use this.')
    : t('Adds {n} s to the end of the video. You can turn it off any time.', { n: OUTRO_CONFIG.seconds });
  return (
    <div className="lf-stack lf-mx__group lf-mx__ending" data-testid="export-ending">
      <H className="lf-mx__label" id="mx-ending">{t('Ending')}</H>
      <div className="lf-mx__ending-row">
        <div className="lf-mx__ending-opts">
          <Checkbox checked={lefa} disabled={off} onChange={(e) => onLefa(e.currentTarget.checked)} label={t('Include “Made with LEFA” outro')} data-testid="export-outro" />
          <Checkbox checked={logo} disabled={off || !lefa || !logoId} onChange={(e) => onLogo(e.currentTarget.checked)} label={t('Add my creator logo')} data-testid="export-outro-logo" />
          <p className="lf-caption lf-mx__ending-note" data-testid="export-outro-note">{note}</p>
          {!off && loop && lefa && <p className="lf-caption lf-mx__ending-warn" role="note" data-testid="export-outro-loop-warn">{t('The ending breaks the loop. It will look like a jump when the video repeats.')}</p>}
          {!off && !logoId && <Link href="/studio/media/brands" className="lf-mx__fix lf-mx__ending-link" data-testid="export-outro-brands">{t('Open Saved kits')}</Link>}
        </div>
        <OutroStill card={card} assets={assets} aspect={aspect} dim={!lefa} />
      </div>
    </div>
  );
}

function OutroStill({ card, assets, aspect, dim }: { card: ProjectSnapshot | null; assets: ExportAsset[]; aspect: MediaAspect; dim: boolean }) {
  const t = useT(); const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = stillSize(aspect);
  useEffect(() => {
    const cv = ref.current; if (!cv || !card) return;
    const ac = new AbortController();
    paintOutroStill(cv, card, assets, aspect, ac.signal).catch(() => { /* 그림을 못 그려도 옵션은 쓸 수 있다 */ });
    return () => ac.abort();
  }, [card, assets, aspect]);
  return (
    <div className="lf-mx__ending-still" style={{ width: w, height: h }} data-dim={dim || !card || undefined} data-testid="export-outro-still">
      {card ? <canvas ref={ref} width={w * 3} height={h * 3} role="img" aria-label={t('Ending card preview')} style={{ width: w, height: h }} /> : <span aria-hidden />}
    </div>
  );
}
