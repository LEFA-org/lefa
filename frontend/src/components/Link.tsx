import type { AnchorHTMLAttributes } from 'react';
import { Link as RouterLink } from 'react-router-dom';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string;
  /** false keeps the scroll position (URL-driven tabs). */
  scroll?: boolean;
};

/**
 * Client-side link with an `href` prop, so it plugs into `ButtonLink as={Link}`, `Card as={Link}` and
 * `Tabs linkAs={Link}` from @lefa/ui. External and protocol-relative URLs stay plain anchors.
 */
export function Link({ href, scroll = true, ...rest }: Props) {
  if (!href.startsWith('/') || href.startsWith('//')) return <a href={href} {...rest} />;
  return <RouterLink to={href} preventScrollReset={!scroll} {...rest} />;
}
