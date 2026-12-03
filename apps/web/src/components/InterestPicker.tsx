import { Bot, Building2, Car, Castle, Clapperboard, Cog, Dices, Landmark, Layers, Palette, Rabbit, Rocket, Scroll, Smile, TrainFront, TreePine, WandSparkles } from 'lucide-react';
import { useState } from 'react';
import { saveInterests } from '@/actions/settings';
import { Button, Chip, useToast } from '@/ui';
import { useT } from '@/lib/i18n';

/** 분류 아이콘 (둘러보기 · 관심 고르기) */
export const CAT_ICON: Record<string, typeof Car> = { Vehicles: Car, Architecture: Landmark, Creatures: Rabbit, Space: Rocket, Mecha: Bot, Castle: Castle, Games: Dices, Town: Building2, Trains: TrainFront, Art: Palette, Dioramas: Layers, Fantasy: WandSparkles, Historical: Scroll, Minifigures: Smile, Nature: TreePine, 'Pop culture': Clapperboard, Technic: Cog };

/** 관심 분류 칩 (여럿 고른다) */
export function InterestChips({ categories, value, onChange }: { categories: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const t = useT();
  return (
    <div className="lf-row lf-row--wrap" style={{ gap: 8 }} role="group" aria-label={t('Interests')}>
      {categories.map((c) => { const I = CAT_ICON[c]; const on = value.includes(c);
        return <Chip key={c} selected={on} icon={I ? <I size={16} /> : undefined} onClick={() => onChange(on ? value.filter((x) => x !== c) : [...value, c])}>{t(c)}</Chip>; })}
    </div>
  );
}

/** 설정 → 관심 분류 */
export function InterestSettings({ categories, initial }: { categories: string[]; initial: string[] }) {
  const t = useT(); const { toast } = useToast();
  const [value, setValue] = useState(initial); const [busy, setBusy] = useState(false);
  const changed = value.join() !== initial.join() || value.length !== initial.length;
  return (
    <div className="lf-stack" style={{ gap: 12 }}>
      <InterestChips categories={categories} value={value} onChange={setValue} />
      <div><Button size="sm" variant="secondary" loading={busy} disabled={!changed} onClick={async () => {
        setBusy(true); const r = await saveInterests(value).finally(() => setBusy(false));
        toast({ title: r?.error ? t(r.error) : t('Interests saved'), tone: r?.error ? 'danger' : 'success' });
      }}>{t('Update interests')}</Button></div>
    </div>
  );
}
