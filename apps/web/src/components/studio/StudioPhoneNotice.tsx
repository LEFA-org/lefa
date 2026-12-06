import { Monitor } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';

// 닫은 때(ms)를 적는다. 문구를 크게 바꾸면 v를 올려 다시 보이게 한다
const KEY = 'lefa.studioPhoneNotice.v1';
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const dismissed = () => {
  try { const at = Number(localStorage.getItem(KEY)); return at > 0 && Date.now() - at < KEEP_MS; } catch { return false; }
};

/** 휴대폰으로 Studio를 열면 컴퓨터를 권한다. 보이는 폭은 CSS(.lf-studio-phone-note)가 정한다 — 모달이 아니다. 닫으면 이 기기에서 30일 */
export function StudioPhoneNotice() {
  const t = useT();
  // Studio 화면은 브라우저에서만 그린다(clientLoader) — 첫 그림부터 저장값을 읽어 깜빡이지 않는다
  const [hidden, setHidden] = useState(dismissed);
  if (hidden) return null;
  const close = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* 저장 못 해도 지금은 닫는다 */ } setHidden(true); };
  return (
    <Alert className="lf-studio-phone-note" tone="info" icon={<Monitor />} title={t('Studio works best on a computer')}
      actions={<Button variant="secondary" size="lg" onClick={close}>{t('Got it')}</Button>}>
      {t('You can look around here, but editing works best on a bigger screen. Open lefa.pics on your computer to upload models, edit works and make videos.')}
    </Alert>
  );
}
