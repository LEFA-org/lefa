import { useEffect, useRef, useState } from 'react';
import { Field, Input } from 'ultima-ds';
import { checkHandleAvailable } from '@/actions/auth';
import { useT } from '@/lib/i18n';
import { cleanHandle, handleProblem } from '@api/lib/handle-rules';

type Status = { kind: 'idle' } | { kind: 'checking' } | { kind: 'ok' } | { kind: 'bad'; msg: string; suggestion?: string };

/**
 * @핸들 입력 — 가입 칸과 첫 로그인 뒤 안내가 같이 쓴다. 입력하는 동안 규칙(바로)과 중복(잠깐 뒤 서버에 물어서)을 보여 준다.
 * 서버가 가입 · 저장 때 다시 확인하므로, 이 표시는 안내일 뿐이다 (그 사이에 누가 가져갈 수 있다)
 */
export function HandleField({ value, onChange, name = 'handle', autoFocus, onStatus }: { value: string; onChange: (v: string) => void; name?: string; autoFocus?: boolean; onStatus?: (ok: boolean) => void }) {
  const t = useT();
  const [st, setSt] = useState<Status>({ kind: 'idle' });
  const seq = useRef(0);
  useEffect(() => {
    const h = cleanHandle(value);
    const n = ++seq.current;
    const done = (s: Status) => { if (n === seq.current) { setSt(s); onStatus?.(s.kind === 'ok'); } };
    if (!h) { done({ kind: 'idle' }); return; }
    const local = handleProblem(h);
    if (local) { done({ kind: 'bad', msg: t(local) }); return; }
    setSt({ kind: 'checking' }); onStatus?.(false);
    const timer = setTimeout(async () => {
      try {
        const r = await checkHandleAvailable(h);
        if (r.ok) done({ kind: 'ok' });
        else done({ kind: 'bad', msg: 'suggestion' in r && r.suggestion ? t('@{handle} is taken.', { handle: h }) : t(r.error), suggestion: 'suggestion' in r ? r.suggestion : undefined });
      } catch { done({ kind: 'idle' }); } // 확인하지 못해도 막지 않는다 — 서버가 가입 때 다시 본다
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Field label={t('Handle')}
      helper={st.kind === 'ok' ? <span role="status" style={{ color: 'var(--color-text-success, var(--color-text-secondary))' }}>{t('@{handle} is available.', { handle: cleanHandle(value) })}</span>
        : st.kind === 'checking' ? t('Checking…') : t('Your public @name, like lefa.pics/@yourname. 3–30 letters, numbers or underscores.')}
      error={st.kind === 'bad' ? <span>{st.msg}{st.suggestion && <> <button type="button" className="lf-link" onClick={() => onChange(st.suggestion!)}>{t('Use @{handle}', { handle: st.suggestion })}</button></>}</span> : undefined}>
      <Input name={name} value={value} onChange={(e) => onChange(e.currentTarget.value.replace(/^@/, ''))} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={30} required size="lg" autoFocus={autoFocus} aria-label={t('Handle')} />
    </Field>
  );
}
