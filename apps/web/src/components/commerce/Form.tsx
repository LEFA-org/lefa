import { useActionState, useEffect, type ReactNode } from 'react';
import { Alert, Button, useToast } from '@/ui';
import type { CommerceState } from '@/actions/commerce';

// 커머스 · 운영 폼: 오류는 폼 위에, 성공은 토스트로. 버튼 모양 · 줄 맞춤을 화면마다 고른다
export function CommerceForm({ action, children, submit, variant = 'primary', size = 'md', side, full, className, label, onDone }: {
  action: (s: CommerceState, f: FormData) => Promise<CommerceState>; children?: ReactNode; submit: string;
  variant?: 'primary' | 'secondary' | 'ghost'; size?: 'sm' | 'md' | 'lg'; side?: ReactNode; full?: boolean; className?: string; label?: string;
  /** 성공하면 (대화상자 닫기 등) */ onDone?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const { toast } = useToast();
  useEffect(() => { if (!state?.ok) return; if (state.message) toast({ title: state.message, tone: 'success' }); onDone?.(); }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form action={formAction} className={['lf-stack', className].filter(Boolean).join(' ')} style={{ gap: 16 }} aria-label={label}>
      {state?.error && <Alert tone="danger" title={state.error} />}
      {children}
      <div className="lf-cm-cform__foot">{side}<Button type="submit" variant={variant} size={size} loading={pending} fullWidth={full}>{submit}</Button></div>
    </form>
  );
}
