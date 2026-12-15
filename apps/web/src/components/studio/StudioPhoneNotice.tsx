import { Monitor } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog } from 'ultima-ds';
import { useT } from '@/lib/i18n';

// 닫은 때(ms)를 적는다. 문구를 크게 바꾸면 v를 올려 다시 보이게 한다
const KEY = 'lefa.studioPhoneNotice.v1';
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
// 휴대폰 폭: 편집기와 같은 760 (EDITOR_CONFIG.phoneMaxWidth)
const PHONE_QUERY = '(max-width: 760px)';

const dismissed = () => {
  try { const at = Number(localStorage.getItem(KEY)); return at > 0 && Date.now() - at < KEEP_MS; } catch { return false; }
};
const onPhone = () => { try { return matchMedia(PHONE_QUERY).matches; } catch { return false; } };

/** 휴대폰으로 Media 편집기(/studio/media/projects/:id/edit)를 열면 "컴퓨터에서 쓰기 좋아요"를 모달로 알린다. 큰 화면에서는 안 뜬다. 닫으면 이 기기에서 30일 */
export function StudioPhoneNotice() {
  const t = useT();
  // Studio 화면은 브라우저에서만 그린다(clientLoader) — 첫 그림부터 폭과 저장값을 읽어 깜빡이지 않는다
  const [open, setOpen] = useState(() => onPhone() && !dismissed());
  const close = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* 저장 못 해도 지금은 닫는다 */ } setOpen(false); };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }} size="sm" className="lf-studio-phone-note" title={t('Studio works best on a computer')}
      description={t('You can look around here, but editing works best on a bigger screen. Open lefa.pics on your computer to upload models, edit works and make videos.')}
      footer={<Button variant="primary" size="lg" onClick={close}>{t('Got it')}</Button>}>
      <div className="lf-row" style={{ justifyContent: 'center' }}><Monitor size={40} aria-hidden /></div>
    </Dialog>
  );
}
