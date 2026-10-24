import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';

export function Field({ label, hint, error, children }: {
  label: string; hint?: ReactNode; error?: string | string[]; children: (id: string, describedBy?: string) => ReactNode;
}) {
  const id = useId();
  const err = Array.isArray(error) ? error[0] : error;
  const describedBy = [hint && `${id}-hint`, err && `${id}-err`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="lefa-field">
      <label className="lefa-field__label" htmlFor={id}>{label}</label>
      {children(id, describedBy)}
      {hint && <span id={`${id}-hint`} className="lefa-field__hint">{hint}</span>}
      {err && <span id={`${id}-err`} className="lefa-field__error" role="alert">{err}</span>}
    </div>
  );
}

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input className="lefa-input" {...p} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select className="lefa-select" {...p} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className="lefa-textarea" {...p} />;

export function Alert({ tone = 'info', children }: { tone?: 'info' | 'warning' | 'danger' | 'success'; children: ReactNode }) {
  return <div className={`lefa-alert lefa-alert--${tone}`} role={tone === 'danger' ? 'alert' : 'status'}><div>{children}</div></div>;
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="lefa-empty">
      <div className="lefa-empty__title">{title}</div>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
