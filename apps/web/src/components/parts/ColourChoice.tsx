import { Palette, X } from 'lucide-react';
import { useState, useTransition } from 'react';
import { chooseColour } from '@/actions/part-colors';
import { useRouter } from '@/lib/navigation';
import { Button, IconButton, NativeSelect, Popover, useToast } from '@/ui';
import type { BomLine } from '@api/lib/queries/project';
import type { ColourPanel } from '@api/lib/queries/part-colors';
import { useT } from '@/lib/i18n';

const SWATCHES = 18; // 목록 앞쪽(흔한 색)은 칸으로, 나머지는 아래 선택 상자로

// BOM 줄 하나의 "색 고르기" (09-06). 색을 정할 수 없는 줄(본색 · 모르는 색 · BrickLink에 없는 색)에만 붙는다.
// 고른 색은 내 계정에만 저장되고 원본 모델과 부품 목록은 그대로다. 비교 · 내려받기 · Wanted List에서만 이 색으로 본다
export function ColourChoice({ revisionId, line, state, palette }: { revisionId: string; line: BomLine; state: ColourPanel['lines'][string]; palette: ColourPanel['palette'] }) {
  const router = useRouter(); const { toast } = useToast(); const t = useT();
  const [open, setOpen] = useState(false); const [pending, start] = useTransition();
  const save = (code: number | null) => start(async () => {
    const r = await chooseColour(revisionId, line.designation, line.color.code, code);
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else { setOpen(false); router.refresh(); }
  });
  const chosen = state.chosen;
  const picker = (
    <Popover open={open} onOpenChange={setOpen} placement="bottom-start" width={300} aria-label={t('Choose a colour for {name}', { name: line.name })}
      trigger={chosen
        ? <Button size="sm" variant="ghost" loading={pending}>{t('Change')}</Button>
        : <Button size="sm" variant="soft" leadingIcon={<Palette size={14} />} loading={pending}>{t('Choose a colour')}</Button>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        <div className="lf-stack" style={{ gap: 2 }}>
          <b>{t('Choose a colour for {name}', { name: line.name })}</b>
          <span className="lf-caption">{t('Only your Build this, downloads and Wanted Lists use it. The model stays as the creator made it.')}</span>
        </div>
        <div className="lf-colourpick__grid" role="group" aria-label={t('Common colours')}>
          {palette.slice(0, SWATCHES).map((c) => (
            <button key={c.code} type="button" className="lf-colourpick__swatch" style={{ background: c.rgb }} title={c.name} aria-label={c.name} aria-pressed={chosen?.code === c.code} onClick={() => save(c.code)} />
          ))}
        </div>
        {palette.length > SWATCHES && (
          <NativeSelect aria-label={t('More colours')} value="" onChange={(e) => { if (e.target.value) save(Number(e.target.value)); }}>
            <option value="">{t('More colours…')}</option>
            {palette.slice(SWATCHES).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </NativeSelect>
        )}
      </div>
    </Popover>
  );
  return (
    <span className="lf-colourpick">
      {chosen ? (
        <>
          <span className="lf-colourpick__chosen"><span className="lf-ptable__dot" style={{ background: chosen.rgb }} aria-hidden />{t('Using {colour}', { colour: chosen.name })}</span>
          {picker}
          <IconButton size="sm" variant="ghost" icon={<X size={14} />} aria-label={t('Clear the colour for {name}', { name: line.name })} disabled={pending} onClick={() => save(null)} />
        </>
      ) : (
        <>
          <span className="lf-caption">{t(state.issue === 'nomatch' ? 'No BrickLink match for this colour' : 'The model doesn’t say which colour')}</span>
          {picker}
        </>
      )}
    </span>
  );
}
