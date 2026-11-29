import { Box, ChevronDown, Import, Plus } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { DropdownMenu, MenuItem } from '@/ui';

// Projects › New project (Figma IMP-E1): 새로 만들기 · 3D 모델 올리기 · 다른 곳에서 가져오기 — 목적이 달라 따로 둔다
export function NewProjectMenu() {
  const router = useRouter();
  const item = (title: string, sub: string) => <span className="lf-menu2"><b>{title}</b><span className="lf-caption">{sub}</span></span>;
  return (
    <DropdownMenu aria-label="New project" width={300} placement="bottom-end" trigger={
      <button type="button" className="ult-button" data-variant="primary" data-size="md">
        <span className="ult-button__icon" aria-hidden><Plus size={16} /></span><span className="ult-button__label">New project</span><span className="ult-button__icon" aria-hidden><ChevronDown size={16} /></span>
      </button>}>
      <MenuItem icon={<Plus size={16} />} onClick={() => router.push('/studio/projects/new')}>{item('Create from scratch', 'Start a new project')}</MenuItem>
      <MenuItem icon={<Box size={16} />} onClick={() => router.push('/studio/projects/new?model=1')}>{item('Import 3D model', 'LDraw · Studio · Litor')}</MenuItem>
      <MenuItem icon={<Import size={16} />} onClick={() => router.push('/studio/import/new')}>{item('Import creations', 'Instagram · photos · folders')}</MenuItem>
    </DropdownMenu>
  );
}
