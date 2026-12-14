// "How to shoot" 안내의 두 문 (실물 창작자 D19):
//  · ShootTip — Media New에서 사진을 고르는 길 위의 한 줄 팁 (전구 · 한 문장 · "See how to shoot" 링크 · 닫기). 닫으면 이 브라우저에서 다시 나타나지 않는다 (localStorage — 막혀 있으면 매번 보인다)
//  · ShootTipsEntry — Quick 편집기 사진 묶음의 Shooting tips 단추 (데스크톱: 머리줄의 아이콘 단추 · 폰: 줄). 닫는 동작이 없고 항상 있다
// 둘 다 같은 ShootGuide를 연다. 카메라를 켜지 않고 서버에 저장하지 않는다
import { ChevronRight, Lightbulb, X } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton, Tooltip } from '@/ui';
import { useT } from '@/lib/i18n';
import { SHOOT_COMMON } from '@/lib/media/shoot-guide';
import { isShootSlug, type ShootSlug } from '@/lib/media/shoot-guide';
import { readLastGuide, useShootTip } from '@/lib/media/shoot-tip';
import { usePhone } from '@/lib/media/use-phone';
import { ShootGuide } from './ShootGuide';
import '@/styles/media-physical-howto.css';

/** Media New의 한 줄 팁. 아직 템플릿이 없으니 안내는 마지막으로 본 템플릿(없으면 Build Timelapse)에서 열린다. afterHide = 닫은 뒤 포커스를 둘 곳 (단추가 사라지므로) */
export function ShootTip({ afterHide }: { afterHide?: () => void }) {
  const t = useT(); const tip = useShootTip(); const [open, setOpen] = useState(false);
  if (!tip.show && !open) return null;
  return (
    <>
      {tip.show && (
        <div className="lf-howto-tip" role="note" data-testid="shoot-tip">
          <span className="lf-howto-tip__text"><Lightbulb size={16} aria-hidden /><span>{t(SHOOT_COMMON.tip.key)}</span></span>
          <Button variant="ghost" className="lf-howto-tip__link" onClick={() => setOpen(true)} data-testid="shoot-tip-open">{t(SHOOT_COMMON.see.key)}</Button>
          <IconButton variant="ghost" className="lf-howto-tip__x" aria-label={t(SHOOT_COMMON.hide.key)} icon={<X size={16} />} onClick={() => { tip.hide(); afterHide?.(); }} data-testid="shoot-tip-hide" />
        </div>
      )}
      {open && <ShootGuide initial={readLastGuide() ?? 'build-timelapse'} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Quick의 Shooting tips. variant: head = 머리줄의 아이콘 단추(데스크톱에서만) · row = 줄(폰에서만) — 부르는 쪽이 자리마다 하나씩 둔다. 안내는 지금 템플릿 칩으로 열린다 */
export function ShootTipsEntry({ slug, variant }: { slug: string | null; variant: 'head' | 'row' }) {
  const t = useT(); const phone = usePhone(); const [open, setOpen] = useState(false);
  if ((variant === 'row') !== phone) return null;
  const label = t(SHOOT_COMMON.button.key);
  const at: ShootSlug = isShootSlug(slug) ? slug : 'build-timelapse';
  return (
    <>
      {variant === 'head'
        ? <Tooltip content={label}><IconButton variant="ghost" size="lg" className="lf-howto-btn" aria-label={label} icon={<Lightbulb size={18} />} onClick={() => setOpen(true)} data-testid="shoot-tips-button" /></Tooltip>
        : <button type="button" className="lf-howto-row" onClick={() => setOpen(true)} data-testid="shoot-tips-row"><Lightbulb size={20} aria-hidden /><span>{label}</span><ChevronRight size={18} aria-hidden /></button>}
      {open && <ShootGuide initial={at} onClose={() => setOpen(false)} />}
    </>
  );
}
