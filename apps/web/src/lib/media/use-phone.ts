import { useEffect, useState } from 'react';
import { SHELL_CONFIG } from '@/components/media/editor-shell/config';

/** 휴대폰 배치 (D5 EDM — SHELL_CONFIG.phoneMaxWidth 이하). 편집기 껍데기와 새 프로젝트 둘러보기가 함께 쓴다 */
export function usePhone() {
  const q = `(max-width: ${SHELL_CONFIG.phoneMaxWidth}px)`;
  const [phone, setPhone] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q); const f = () => setPhone(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return phone;
}
