// next/link 자리: href를 받아 React Router 링크로 (마우스를 올리면 다음 화면 데이터를 미리 읽는다)
import type { ComponentProps } from 'react';
import { Link as RRLink } from 'react-router';

type Props = Omit<ComponentProps<typeof RRLink>, 'to' | 'prefetch'> & { href: string; prefetch?: boolean | null; scroll?: boolean };
export default function Link({ href, prefetch, scroll, ...rest }: Props) {
  return <RRLink to={href} prefetch={prefetch === false ? 'none' : 'intent'} preventScrollReset={scroll === false} {...rest} />;
}
