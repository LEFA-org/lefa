import { Check, X } from 'lucide-react';
import { Button, Dialog } from '@/ui';
import { plural } from './Bits';

/** AI에 보내기 전 동의 (Figma IMP-16): 무엇을 보내고 무엇을 보내지 않는지. 누를 때마다 묻는다 */
export function AiConsent({ step, count, word, open, onClose, onConfirm }: { step: 'classify' | 'organize'; count: number; word: string; open: boolean; onClose: () => void; onConfirm: () => void }) {
  const sent = [`Captions of the ${plural(count, word)} you selected`, `One photo from each ${word}`, 'Nothing else from your import'];
  const never = ['Your account name and @mentions', 'Location and camera details', `${word[0]!.toUpperCase()}${word.slice(1)}s you didn’t select`];
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={step === 'classify' ? `Sort these ${word}s with AI?` : 'Group these posts with AI?'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={onConfirm}>{step === 'classify' ? 'Sort with AI' : 'Group with AI'}</Button></>}>
      <div className="lf-stack" style={{ gap: 16 }}>
        <p className="lf-caption" style={{ fontSize: 14 }}>{step === 'classify'
          ? `AI looks for ${word}s that aren’t LEGO and unselects them. You can change every choice afterwards.`
          : 'AI groups posts that show the same build and suggests titles, tags and roles. Your current groups are replaced; change anything afterwards.'}</p>
        <div className="lf-im-consent">
          <div className="lf-stack" style={{ gap: 8 }}><b>Sent to Google Gemini</b>{sent.map((s) => <span key={s} className="lf-row lf-caption" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><Check size={14} style={{ flex: 'none', marginTop: 2 }} />{s}</span>)}</div>
          <div className="lf-stack" style={{ gap: 8 }}><b>Never sent</b>{never.map((s) => <span key={s} className="lf-row lf-caption" style={{ gap: 8, alignItems: 'flex-start', flexWrap: 'nowrap' }}><X size={14} style={{ flex: 'none', marginTop: 2 }} />{s}</span>)}</div>
        </div>
        <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>Google uses them only to make these suggestions. Keep going by hand any time — nothing is created until you review.</p>
      </div>
    </Dialog>
  );
}
