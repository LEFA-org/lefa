import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { NotFound } from '@/components/NotFound';

export default function RootNotFound() {
  return (
    <>
      <header className="lf-notfound__bar"><Link href="/explore" aria-label="Lefa home"><Logo /></Link></header>
      <NotFound />
    </>
  );
}
