import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

type Variant = 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger';
interface Common { variant?: Variant; size?: 'lg' | 'md' | 'sm'; icon?: boolean; children?: ReactNode }

export function Button({ variant = 'primary', size = 'md', icon, className, type = 'button', ...rest }: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx('lefa-btn', `lefa-btn--${variant}`, size !== 'md' && `lefa-btn--${size}`, icon && 'lefa-btn--icon', className)} {...rest} />;
}

/** Link styled as a button. Pass `as` (e.g. a router Link) to keep client-side routing. */
export function ButtonLink({ variant = 'primary', size = 'md', icon, className, as: As = 'a', ...rest }: Common & AnchorHTMLAttributes<HTMLAnchorElement> & { as?: any; href: string }) {
  return <As className={cx('lefa-btn', `lefa-btn--${variant}`, size !== 'md' && `lefa-btn--${size}`, icon && 'lefa-btn--icon', className)} {...rest} />;
}
