// 접수한 뒤: 접수 번호(복사) · 지금 상태. 로그인하지 않은 사람에게는 답장이 가지 않는다
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';

export function Sent({ receipt, member }: { receipt: string; member: boolean }) {
  const t = useT(); const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(receipt); setCopied(true); } catch { /* 번호는 눌러서 고를 수 있다 */ } };
  const steps = [t.ctx('Received', 'feedback step'), t.ctx('Checking', 'feedback step'), t.ctx('Answer', 'feedback step')];
  return (
    <div className="lf-fbk-done">
      <span className="lf-fbk-done__mark" aria-hidden><Check size={28} /></span>
      <div role="status" className="lf-stack" style={{ gap: 8 }}>
        <h3>{t('We got your feedback')}</h3>
        <p>{member ? t('We’ll send a notification when its status changes or we reply.') : t('We can’t reply to you. Note your receipt number so we can find this if you contact us.')}</p>
      </div>
      <div className="lf-fbk-box lf-fbk-done__receipt">
        <span>{t('Receipt number')}</span>
        <strong data-testid="feedback-receipt">{receipt}</strong>
        <Button variant="secondary" size="sm" leadingIcon={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy}><span aria-live="polite">{copied ? t('Copied') : t('Copy number')}</span></Button>
      </div>
      {member && (
        <div className="lf-fbk-done__state">
          <span>{t('Status now')}</span>
          <ol>{steps.map((s, i) => <li key={s} aria-current={i === 0 ? 'step' : undefined}>{s}</li>)}</ol>
        </div>
      )}
    </div>
  );
}
