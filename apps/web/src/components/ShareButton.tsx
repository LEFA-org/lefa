import { Send, Share2 } from 'lucide-react';
import { Button, useToast } from 'ultima-ds';

export async function shareLink(path: string, toast: ReturnType<typeof useToast>['toast']) {
  const url = new URL(path, location.origin).toString();
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ url }); return; } catch { /* 취소 */ } }
  await navigator.clipboard.writeText(url);
  toast({ title: 'Link copied', tone: 'success' });
}

// overlay: 사진 위 동그란 버튼 (모바일 프로젝트 머리). variant · size는 버튼 모양을 바꿀 때
export function ShareButton({ path, label = 'Share', overlay, variant = 'ghost', size = 'sm' }: { path: string; label?: string; overlay?: boolean; variant?: 'ghost' | 'secondary'; size?: 'sm' | 'md' }) {
  const { toast } = useToast();
  if (overlay) return <button type="button" className="lf-overlay-btn" aria-label={label} onClick={() => shareLink(path, toast)}><Share2 size={16} /></button>;
  return <Button variant={variant} size={size} leadingIcon={variant === 'secondary' ? <Share2 size={16} /> : <Send size={16} />} onClick={() => shareLink(path, toast)}>{label}</Button>;
}
