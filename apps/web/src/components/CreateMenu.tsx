// 전역 "만들기" (CREATOR_SPACE_ENABLED): 작품 등록 · 미디어 만들기. 넓은 화면은 머리의 메뉴, 휴대폰은 아래 탭의 시트.
// 로그인 전에 고르면 로그인한 뒤 고른 곳으로 이어진다
import { Clapperboard, Plus, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import Link from '@/components/Link';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { useT } from '@/lib/i18n';
import { Drawer, DropdownMenu, MenuItem } from '@/ui';

function useCreateItems() {
  const { viewer, mediaLab, mediaV2 } = useRoot(); const t = useT();
  const to = (path: string) => (viewer ? path : `/login?next=${encodeURIComponent(path)}`);
  return [
    { href: to('/studio/projects/new'), icon: <Upload size={20} />, title: t('Add a work'), sub: t('Start a private draft with whatever you have: photos, video or a model') },
    ...(mediaLab ? [{ href: to(mediaV2 ? '/studio/media/new' : '/studio/media'), icon: <Clapperboard size={20} />, title: t('Make media'), sub: t('Videos, photos and card news. You don’t need to add a work first') }] : []),
  ];
}
const Item = ({ title, sub }: { title: string; sub: string }) => <span className="lf-menu2 lf-create-item"><b>{title}</b><span className="lf-caption">{sub}</span></span>;

export function CreateMenu() {
  const router = useRouter(); const t = useT(); const { viewer } = useRoot(); const items = useCreateItems();
  return (
    <DropdownMenu aria-label={t('Create')} width={360} placement="bottom-end" trigger={
      <button type="button" className="ult-button" data-variant={viewer ? 'primary' : 'secondary'} data-size="md">
        <span className="ult-button__icon" aria-hidden><Plus size={16} /></span><span className="ult-button__label">{t('Create')}</span>
      </button>}>
      {items.map((i) => <MenuItem key={i.href} icon={i.icon} onClick={() => router.push(i.href)}><Item title={i.title} sub={i.sub} /></MenuItem>)}
    </DropdownMenu>
  );
}

export function CreateTab() {
  const t = useT(); const items = useCreateItems(); const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}><Plus size={22} />{t('Create')}</button>
      <Drawer open={open} onOpenChange={setOpen} title={t('Create')} closeLabel={t('Close')} className="lf-create-sheet">
        <div className="lf-stack" style={{ gap: 8 }}>
          {items.map((i) => <Link key={i.href} href={i.href} className="lf-create-sheet__item" onClick={() => setOpen(false)}>{i.icon}<Item title={i.title} sub={i.sub} /></Link>)}
        </div>
      </Drawer>
    </>
  );
}
