import { Image as ImageIcon, Link2, Send, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Popover, useToast } from 'ultima-ds';
import { sendEvent, type ShareTarget } from '@/lib/events';
import { useT } from '@/lib/i18n';

/** copied: 복사했을 때 토스트 문구 (부르는 쪽에서 번역해 넘긴다). target이 있으면 공유를 센다 (share_clicked — 한 번 누름에 한 번) */
export async function shareLink(path: string, toast: ReturnType<typeof useToast>['toast'], copied = 'Link copied', target?: ShareTarget) {
  const url = new URL(path, location.origin).toString();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    if (target) sendEvent({ kind: 'share_clicked', target, detail: 'native' });
    try { await navigator.share({ url }); return; } catch { /* 취소 — 복사로 */ }
  } else if (target) sendEvent({ kind: 'share_clicked', target, detail: 'copy-link' });
  await copyLink(url, toast, copied);
}
async function copyLink(url: string, toast: ReturnType<typeof useToast>['toast'], copied: string) {
  await navigator.clipboard.writeText(url);
  toast({ title: copied, tone: 'success' });
}

// overlay: 사진 위 동그란 버튼 (모바일 프로젝트 머리). variant · size는 버튼 모양을 바꿀 때
export function ShareButton({ path, label: labelProp, overlay, variant = 'ghost', size = 'sm', target }: { path: string; label?: string; overlay?: boolean; variant?: 'ghost' | 'secondary'; size?: 'sm' | 'md'; target?: ShareTarget }) {
  const { toast } = useToast(); const t = useT();
  const label = labelProp ?? t('Share'); const copied = t('Link copied');
  if (overlay) return <button type="button" className="lf-overlay-btn" aria-label={label} onClick={() => shareLink(path, toast, copied, target)}><Share2 size={16} /></button>;
  return <Button variant={variant} size={size} leadingIcon={variant === 'secondary' ? <Share2 size={16} /> : <Send size={16} />} onClick={() => shareLink(path, toast, copied, target)}>{label}</Button>;
}

/**
 * 작품 화면의 공유 메뉴 (S1 · SHW-03 · Figma D1 P02 Share menu · M05c): 링크 복사(주소를 보인다) · 공유 카드 내려받기 · 기기의 공유(있을 때만),
 * 아래에 "How it looks when shared" 카드 미리보기. 폰에서는 아래에서 올라오는 시트로 (styles/project.css).
 * 복사 · 카드 · 공유는 share_clicked로 센다 (미리보기를 보는 것은 세지 않는다). card: 서버가 그린 카드 주소 (/og/…)
 */
export function ShareMenu({ path, target, card, title, overlay }: { path: string; target: ShareTarget; card: string; title: string; overlay?: boolean }) {
  const { toast } = useToast(); const t = useT();
  const [native, setNative] = useState(false); const [open, setOpen] = useState(false); const [href, setHref] = useState(path);
  useEffect(() => { setNative(typeof navigator.share === 'function'); setHref(new URL(path, location.origin).toString()); }, [path]); // 서버가 그린 첫 화면과 맞추려고 그린 뒤에 본다
  const shown = href.replace(/^https?:\/\//, '').replace(/([0-9a-f]{4})[0-9a-f-]{24,}([0-9a-f]{3})$/i, '$1…$2'); // 긴 id는 줄여 보인다 (복사는 전체)
  const copy = () => { sendEvent({ kind: 'share_clicked', target, detail: 'copy-link' }); setOpen(false); void copyLink(href, toast, t('Link copied')); };
  const share = () => { sendEvent({ kind: 'share_clicked', target, detail: 'native' }); setOpen(false); navigator.share({ url: href, title }).catch(() => undefined); };
  const file = `lefa-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'card'}.png`;
  const trigger = overlay
    ? <button type="button" className="lf-overlay-btn" aria-label={t('Share')}><Share2 size={16} /></button>
    : <Button variant="secondary" size="sm" leadingIcon={<Share2 size={16} />}>{t('Share')}</Button>;
  return (
    <Popover trigger={trigger} open={open} onOpenChange={setOpen} width={300} aria-label={t('Share this work')} className="lf-share-pop" placement="bottom-end">
      <p className="lf-share-pop__title">{t('Share this work')}</p>
      <button type="button" className="lf-share-pop__item" onClick={copy}>
        <Link2 size={16} aria-hidden /><span><b>{t('Copy link')}</b><small>{shown}</small></span>
      </button>
      <a className="lf-share-pop__item" href={card} download={file} onClick={() => { sendEvent({ kind: 'share_clicked', target, detail: 'card' }); setOpen(false); }}>
        <ImageIcon size={16} aria-hidden /><span><b>{t('Download share card')}</b><small>{t('1200 × 630 PNG')}</small></span>
      </a>
      {native && (
        <button type="button" className="lf-share-pop__item" onClick={share}>
          <Share2 size={16} aria-hidden /><span><b>{t('Share to…')}</b><small>{t('Instagram, X, Messages')}</small></span>
        </button>
      )}
      <div className="lf-share-pop__preview">
        <p>{t('How it looks when shared')}</p>
        {open && <img className="lf-share-card" src={card} alt={t('Share card preview')} width={1200} height={630} />}
      </div>
    </Popover>
  );
}
