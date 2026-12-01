import { ArrowLeft } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { IconButton } from 'ultima-ds';
import { useT } from '@/lib/i18n';

// 이 사이트 안에서 왔으면 뒤로, 바로 들어왔으면 fallback으로. overlay: 사진 위 동그란 버튼
export function BackButton({ fallback, label: given, overlay }: { fallback: string; label?: string; overlay?: boolean }) {
  const router = useRouter(); const t = useT(); const label = given ?? t('Back');
  const back = () => { if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) router.back(); else router.push(fallback); };
  if (overlay) return <button type="button" className="lf-overlay-btn" aria-label={label} onClick={back}><ArrowLeft size={16} /></button>;
  return <IconButton variant="secondary" icon={<ArrowLeft size={16} />} aria-label={label} onClick={back} />;
}
