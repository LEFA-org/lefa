// "How to shoot" 안내의 두 문 (실물 창작자 D19):
//  · ShootTip — Media New에서 사진을 고르는 길 위의 한 줄 팁 (전구 · 한 문장 · "See how to shoot" 링크 · 닫기). 닫으면 이 브라우저에서 다시 나타나지 않는다 (localStorage — 막혀 있으면 매번 보인다)
//  · ShootTipsEntry — Quick 편집기 사진 묶음의 Shooting tips 단추 (데스크톱: 머리줄의 아이콘 단추 · 폰: 줄). 닫는 동작이 없고 항상 있다
// 둘 다 같은 ShootGuide를 연다. 카메라를 켜지 않고 서버에 저장하지 않는다
import { ChevronRight, Lightbulb, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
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

/**
 * Quick의 안내가 열려 있는지 · 어느 칩인지. 폰을 가로로 돌리면 머리줄 단추(head)와 줄(row)이 서로 바뀌어 다시 그려지므로, 열린 상태를 단추 밖(모듈)에 둬서 돌려도 안내가 닫히지 않게 한다.
 * 안내는 지금 배치에 맞는 단추 쪽에서만 그린다 (둘이 같이 그리지 않게). 화면을 떠나 단추가 모두 사라지면 닫는다
 */
let guide: { open: boolean; slug: ShootSlug } = { open: false, slug: 'build-timelapse' };
let mounted = 0;
const subs = new Set<() => void>();
const setGuide = (next: typeof guide) => { guide = next; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Quick의 Shooting tips. variant: head = 머리줄의 아이콘 단추(데스크톱에서만) · row = 줄(폰에서만) — 부르는 쪽이 자리마다 하나씩 둔다. 안내는 지금 템플릿 칩으로 열린다 */
export function ShootTipsEntry({ slug, variant }: { slug: string | null; variant: 'head' | 'row' }) {
  const t = useT(); const phone = usePhone(); const g = useSyncExternalStore(subscribe, () => guide, () => guide);
  const show = (variant === 'row') === phone;
  useEffect(() => {
    if (!show) return;
    mounted += 1;
    return () => { mounted -= 1; queueMicrotask(() => { if (mounted === 0 && guide.open) setGuide({ ...guide, open: false }); }); };
  }, [show]);
  if (!show) return null;
  const label = t(SHOOT_COMMON.button.key);
  const at: ShootSlug = isShootSlug(slug) ? slug : 'build-timelapse';
  const open = () => setGuide({ open: true, slug: at });
  return (
    <>
      {variant === 'head'
        ? <Tooltip content={label}><IconButton variant="ghost" size="lg" className="lf-howto-btn" aria-label={label} icon={<Lightbulb size={18} />} onClick={open} data-testid="shoot-tips-button" /></Tooltip>
        : <button type="button" className="lf-howto-row" onClick={open} data-testid="shoot-tips-row"><Lightbulb size={20} aria-hidden /><span>{label}</span><ChevronRight size={18} aria-hidden /></button>}
      {g.open && <ShootGuide initial={g.slug} onSlug={(s) => setGuide({ ...guide, slug: s })} onClose={() => setGuide({ ...guide, open: false })} />}
    </>
  );
}
