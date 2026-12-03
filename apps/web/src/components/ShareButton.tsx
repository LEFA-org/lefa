import { Image as ImageIcon, Link2, Send, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Dialog, DropdownMenu, MenuItem, useToast } from 'ultima-ds';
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
 * 작품 화면의 공유 메뉴 (S1 · SHW-03): 링크 복사 · 기기의 공유(있을 때만) · 공유 카드 미리보기.
 * 복사와 공유는 share_clicked로 센다 (미리보기는 공유가 아니라 세지 않는다). card: 서버가 그린 카드 주소 (/og/…)
 */
export function ShareMenu({ path, target, card, overlay }: { path: string; target: ShareTarget; card: string; overlay?: boolean }) {
  const { toast } = useToast(); const t = useT();
  const [native, setNative] = useState(false); const [preview, setPreview] = useState(false);
  useEffect(() => { setNative(typeof navigator.share === 'function'); }, []); // 서버가 그린 첫 화면과 맞추려고 그린 뒤에 본다
  const url = () => new URL(path, location.origin).toString();
  const copy = () => { sendEvent({ kind: 'share_clicked', target, detail: 'copy-link' }); void copyLink(url(), toast, t('Link copied')); };
  const share = () => { sendEvent({ kind: 'share_clicked', target, detail: 'native' }); navigator.share({ url: url() }).catch(() => undefined); };
  const trigger = overlay
    ? <button type="button" className="lf-overlay-btn" aria-label={t('Share')}><Share2 size={16} /></button>
    : <Button variant="ghost" size="sm" leadingIcon={<Send size={16} />}>{t('Share')}</Button>;
  return (
    <>
      <DropdownMenu aria-label={t('Share')} width={220} trigger={trigger}>
        <MenuItem icon={<Link2 size={16} />} onClick={copy}>{t('Copy link')}</MenuItem>
        {native && <MenuItem icon={<Share2 size={16} />} onClick={share}>{t('Share via…')}</MenuItem>}
        <MenuItem icon={<ImageIcon size={16} />} onClick={() => setPreview(true)}>{t('Preview card')}</MenuItem>
      </DropdownMenu>
      <Dialog open={preview} onOpenChange={setPreview} title={t('Share card')} description={t('This is how a link to this page looks when it’s shared.')}
        footer={<><Button variant="ghost" onClick={() => setPreview(false)}>{t('Close')}</Button><Button variant="primary" leadingIcon={<Link2 size={16} />} onClick={() => { copy(); setPreview(false); }}>{t('Copy link')}</Button></>}>
        {preview && <img className="lf-share-card" src={card} alt={t('Share card preview')} width={1200} height={630} />}
      </Dialog>
    </>
  );
}
