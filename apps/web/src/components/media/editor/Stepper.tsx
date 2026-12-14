// 휴대폰 시트의 스테퍼 (Fine-tune 슬라이스 D · DM02 · DM03): [−] 값 [+] — 단추는 44px. 값을 직접 치는 칸 대신 한 칸씩 (숫자 칸은 컴퓨터의 Audio 패널이 그대로 있다)
import { Minus, Plus } from 'lucide-react';
import { IconButton } from 'ultima-ds';
import { useT } from '@/lib/i18n';

export function Stepper({ label, valueText, onDec, onInc, decDisabled, incDisabled, testId }: {
  label: string; valueText: string; onDec: () => void; onInc: () => void; decDisabled?: boolean; incDisabled?: boolean; testId?: string;
}) {
  const t = useT();
  return (
    <div className="lf-ftv-step" role="group" aria-label={label} data-testid={testId}>
      <span className="lf-ftv-step__label" aria-hidden>{label}</span>
      <IconButton size="lg" variant="secondary" icon={<Minus size={16} />} aria-label={t('Decrease {name}', { name: label })} disabled={decDisabled} onClick={onDec} data-testid={testId ? `${testId}-dec` : undefined} />
      <output className="lf-ftv-step__value" aria-live="polite" data-testid={testId ? `${testId}-value` : undefined}>{valueText}</output>
      <IconButton size="lg" variant="secondary" icon={<Plus size={16} />} aria-label={t('Increase {name}', { name: label })} disabled={incDisabled} onClick={onInc} data-testid={testId ? `${testId}-inc` : undefined} />
    </div>
  );
}
