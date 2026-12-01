import { Send, Share2 } from 'lucide-react';
import { Button, useToast } from 'ultima-ds';
import { useT } from '@/lib/i18n';

/** copied: 복사했을 때 토스트 문구 (부르는 쪽에서 번역해 넘긴다) */
export async function shareLink(path: string, toast: ReturnType<typeof useToast>['toast'], copied = 'Link copied') {
  const url = new URL(path, location.origin).toString();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ url }); return; } catch { /* 취소 */ } }
  await navigator.clipboard.writeText(url);
  toast({ title: copied, tone: 'success' });
}

// overlay: 사진 위 동그란 버튼 (모바일 프로젝트 머리). variant · size는 버튼 모양을 바꿀 때
export function ShareButton({ path, label: labelProp, overlay, variant = 'ghost', size = 'sm' }: { path: string; label?: string; overlay?: boolean; variant?: 'ghost' | 'secondary'; size?: 'sm' | 'md' }) {
  const { toast } = useToast(); const t = useT();
  const label = labelProp ?? t('Share'); const copied = t('Link copied');
  if (overlay) return <button type="button" className="lf-overlay-btn" aria-label={label} onClick={() => shareLink(path, toast, copied)}><Share2 size={16} /></button>;
  return <Button variant={variant} size={size} leadingIcon={variant === 'secondary' ? <Share2 size={16} /> : <Send size={16} />} onClick={() => shareLink(path, toast, copied)}>{label}</Button>;
}
