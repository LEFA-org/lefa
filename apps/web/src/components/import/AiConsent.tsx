import { Check, X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { Button, Dialog } from '@/ui';

/** AI에 보내기 전 동의 (Figma IMP-16): 무엇을 보내고 무엇을 보내지 않는지. 누를 때마다 묻는다 */
export function AiConsent({ step, count, word, open, onClose, onConfirm }: { step: 'classify' | 'organize'; count: number; word: string; open: boolean; onClose: () => void; onConfirm: () => void }) {
  const t = useT();
  const posts = word === 'post'; // word는 'post' 또는 'photo' — 언어마다 문장 하나씩
  const sent = [t('Captions of the {items} you selected', { items: t.plural(count, word) }), posts ? t('One photo from each post') : t('Each photo you selected'), t('Nothing else from your import')];
  const never = [t('Your account name and @mentions'), t('Location and camera details'), posts ? t('Posts you didn’t select') : t('Photos you didn’t select')];
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={step === 'classify' ? (posts ? t('Let AI find posts that aren’t LEGO?') : t('Let AI find photos that aren’t LEGO?')) : t('Group these posts with AI?')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" onClick={onConfirm}>{step === 'classify' ? t('Find non-LEGO with AI') : t('Group with AI')}</Button></>}>
      <div className="lf-stack" style={{ gap: 16 }}>
        <p className="lf-caption" style={{ fontSize: 14 }}>{step === 'classify'
          ? (posts ? t('AI looks for posts that aren’t LEGO and unselects them. You can change every choice afterwards.') : t('AI looks for photos that aren’t LEGO and unselects them. You can change every choice afterwards.'))
          : t('AI groups posts that show the same build and suggests titles, tags and roles. Your current groups are replaced; change anything afterwards.')}</p>
        <div className="lf-im-consent">
          <div className="lf-stack" style={{ gap: 8 }}><b>{t('Sent to Google Gemini')}</b>{sent.map((s) => <span key={s} className="lf-row lf-caption" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><Check size={14} style={{ flex: 'none', marginTop: 2 }} />{s}</span>)}</div>
          <div className="lf-stack" style={{ gap: 8 }}><b>{t('Never sent')}</b>{never.map((s) => <span key={s} className="lf-row lf-caption" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><X size={14} style={{ flex: 'none', marginTop: 2 }} />{s}</span>)}</div>
        </div>
        <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('Google uses them only to make these suggestions. Keep going by hand any time — nothing is created until you review.')}</p>
      </div>
    </Dialog>
  );
}
