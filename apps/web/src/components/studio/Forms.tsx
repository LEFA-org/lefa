import { useActionState, useEffect, type ReactNode } from 'react';
import { Alert, Button, useToast } from 'ultima-ds';
import type { ActionState } from '@/actions/studio';
import { useT } from '@/lib/i18n';

// 서버 액션 폼 — 저장 버튼 · 오류 · 성공 토스트
export function ActionForm({ action, children, submit, footer, encType }: { action: (s: ActionState, f: FormData) => Promise<ActionState>; children: ReactNode; submit?: string; footer?: ReactNode; encType?: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const { toast } = useToast(); const t = useT();
  useEffect(() => { if (state?.ok && state.message) toast({ title: state.message, tone: 'success' }); }, [state, toast]);
  return (
    <form action={formAction} className="lf-stack" style={{ gap: 16 }} encType={encType}>
      {state?.error && <Alert tone="danger" title={t(state.error)} />}
      {children}
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}>{footer}<Button type="submit" variant="primary" loading={pending}>{submit ?? t('Save')}</Button></div>
    </form>
  );
}
