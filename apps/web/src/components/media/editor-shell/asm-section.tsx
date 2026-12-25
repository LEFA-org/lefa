// "조립" 템플릿의 조립 스타일 (Make it yours · Motion 묶음의 맨 위 — 조립 재설계 S2): 설명서처럼(기본) · 퍼져서 모이기. 고른 스타일의 한 줄 설명, 단계 없는 모델이면 편집기에만 한 줄 안내.
// 편집은 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장): 템플릿을 같은 slug로 다시 만들어 조립 장면 · 구도만 바뀌고 글자 · 배경 · 길이는 그대로다 (previewTemplateSwitchStyled).
// 사람이 고른 스타일(기본이 아닌 것)만 direction.motion.variant에 남는다. 스타일 → 엔진 매핑은 media-scene/assembly의 ASSEMBLY_STYLE_ENGINES 한 곳.
// 그 아래 "Assembly speed" 슬라이더 (설계 4.1): 길이 방식마다 뜻이 다르다 — media-scene/assembly-speed. Target에서는 슬라이더 대신 한 줄. 놓을 때 한 번만 적용한다 (편집 한 번 = 되돌리기 한 단계).
import { Blocks, Gauge, Info, Layers } from 'lucide-react';
import { useId, useMemo } from 'react';
import { Button, SegmentedControl, useToast } from '@/ui';
import { ASM_SLUG, ASM_STYLES, ASM_STYLE_DESCS, ASM_STYLE_NAMES, asmStyleFrom, type AsmStyle } from '@api/lib/media-assembly-config';
import { asmGroupsOf, asmSpeedOf, hasAsmSection, hasNoSteps } from '@api/lib/media-scene/assembly';
import { recommendGroups } from '@api/lib/media-scene/assembly-sequence';
import { previewTemplateSwitchStyled } from '@api/lib/media-scene/style';
import { asmPaceView, setAsmSpeed } from '@api/lib/media-scene/assembly-speed';
import { CommitSlider } from '../editor/SequencePanel';
import { formatSetting } from '../editor/sequence-controls';
import { templateMemo } from './gallery';
import { useShellContext, type Shell } from './useShell';
import '@/styles/media-tplv3-loop.css';

/** 조립 스타일 묶음을 보일지: **저장된** 템플릿이 조립이고 모델 장면이 있을 때만 (옛 slug로 만든 프로젝트는 보이지 않는다 — hasAsmSection) */
export const hasAsmGroup = (sh: Pick<Shell, 's'>) => hasAsmSection(sh.s);
export const asmChoice = (s: Shell['s']): AsmStyle => asmStyleFrom(s.direction?.motion?.variant);
/** 닫힌 머리글 한 줄에 붙는 말: 지금 스타일의 이름 */
export const asmSummary = ({ t, s }: Pick<Shell, 't' | 's'>): string[] => [t(ASM_STYLE_NAMES[asmChoice(s)])];

export function AsmBody() {
  const sh = useShellContext(); const { t, s, p, modelInfo, edit, ed, play } = sh; const { toast } = useToast();
  const now = asmChoice(s);
  // 단계 없는 파일의 안내는 Motion에 이미 "Staged build" 상자가 있다 (같은 말을 두 번 하지 않는다) — 그 상자가 없을 때만 한 줄을 붙인다
  const staged = templateMemo(s) === 'Your file has no build steps, so this shows the look, not the real order.';
  const set = (style: AsmStyle) => {
    if (!modelInfo || style === now) return; // 모델을 아직 못 읽었으면 장면을 다시 만들 수 없다 (빈 모델로 만들면 조립이 사라진다)
    let done = false;
    edit((x) => { const r = previewTemplateSwitchStyled(x, ASM_SLUG, { model: modelInfo, hasBuildSteps: !!p.model?.steps, variant: style }); done = true; return { ok: true as const, snapshot: r.snapshot }; });
    if (done) { play.seek(0); toast({ title: t('Assembly style: {name}', { name: t(ASM_STYLE_NAMES[style]) }), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } }); }
  };
  return (
    <div className="lf-lp" data-testid="asm-body">
      <div className="lf-lp-sec" data-testid="asm-style">
        <span className="lf-lp-label"><Layers size={14} aria-hidden /> {t('Assembly style')}</span>
        <SegmentedControl<AsmStyle> aria-label={t('Assembly style')} size="md" fullWidth value={now} data-testid="asm-style-seg"
          options={ASM_STYLES.map((v) => ({ value: v, label: t(ASM_STYLE_NAMES[v]) }))} onValueChange={(v) => set(v)} />
        <p className="lf-lp-cap" data-testid="asm-style-desc">{t(ASM_STYLE_DESCS[now])}</p>
        {hasNoSteps(modelInfo) && !staged && <p className="lf-lp-cap lf-tr-info" data-testid="asm-nosteps"><Info size={16} aria-hidden />{t('This model has no build steps, so it’s built from the bottom up.')}</p>}
      </div>
      <AsmSpeed />
      <AsmChunksButton />
    </div>
  );
}

/** 조립 덩어리 (시안 B1): 처음 만들 때 본 "덩어리 나누기" 화면을 다시 연다. 단추에는 지금 덩어리 수 (저장한 것, 없으면 추천) */
function AsmChunksButton() {
  const sh = useShellContext(); const { t, s, modelInfo } = sh;
  const stored = asmGroupsOf(s);
  const n = useMemo(() => (stored ? stored.length : modelInfo ? recommendGroups(modelInfo).length : null), [stored, modelInfo]);
  return (
    <div className="lf-lp-sec lf-asm-chunks" data-testid="asm-chunks">
      <span className="lf-lp-label"><Blocks size={14} aria-hidden /> {t('Assembly chunks')}</span>
      <Button variant="secondary" leadingIcon={<Blocks size={18} />} disabled={!modelInfo || n === null} onClick={sh.openChunks} data-testid="asm-chunks-open">{n === null ? t('Assembly chunks') : t('Split into chunks · {n}', { n })}</Button>
      <p className="lf-lp-cap">{t('Set the build order and camera angle for each chunk. This reopens the screen you saw when you first made it.')}</p>
    </div>
  );
}

function AsmSpeed() {
  const sh = useShellContext(); const { t, s, p, modelInfo, edit, ed, play } = sh; const { toast } = useToast();
  const id = useId();
  const view = asmPaceView(s, modelInfo);
  if (!view) return null;
  const stored = asmSpeedOf(s);
  // 저장값이 빠른 쪽 끝을 넘으면(예전 저장본 · 짧아진 Manual 장면) 화면은 끝값이지만 장면은 옛 속도 그대로다. Slider는 값이 같으면 알리지 않아서, 보이지 않을 만큼 낮춰 넘겨 끝을 눌러도 적용되게 한다
  const stale = stored > view.max; const shown = stale ? view.max - 1e-6 : view.value;
  // 빠르게 할 여지가 없으면 Manual(1×부터)에서 양 끝이 같아진다 — 모양은 그대로 두고 움직이지 않게
  const flat = view.max <= view.min; const max = flat ? view.min + view.step : view.max;
  const set = (picked: number) => {
    const speed = Math.min(picked, view.max);
    if (!modelInfo || speed === stored) return;
    let done = false;
    edit((x) => { const r = setAsmSpeed(x, speed, { model: modelInfo, hasBuildSteps: !!p.model?.steps }); done = r.ok; return r; });
    if (done) { play.seek(0); toast({ title: t('Assembly speed: {value}', { value: formatSetting('speed', speed) }), tone: 'success', action: { label: t('Undo'), onClick: () => ed.undo() } }); }
  };
  return (
    <div className="lf-lp-sec lf-asm-speed" data-testid="asm-speed">
      <span className="lf-lp-label" id={id}><Gauge size={14} aria-hidden /> {t('Assembly speed')}</span>
      {view.mode === 'target'
        ? <p className="lf-lp-cap" data-testid="asm-speed-target">{t('The target length sets the assembly speed.')}</p>
        : <>
          <CommitSlider c={{ key: 'speed', kind: 'range', label: 'Assembly speed', min: view.min, max, step: view.step, initial: shown }} labelId={id} value={shown} disabled={!modelInfo || (flat && !stale)} onCommit={set}
            marks={[{ value: view.min, label: t('Slower') }, { value: max, label: t('Faster') }]} />
          <p className="lf-lp-cap" data-testid="asm-speed-about">{t('About {n}s of assembly', { n: view.seconds })}</p>
        </>}
      {view.overlap && <p className="lf-lp-cap lf-tr-info" data-testid="asm-speed-overlap"><Info size={16} aria-hidden />{t('At this length, parts may overlap as they fly in.')}</p>}
      {view.slowLimited && view.mode === 'auto' && <p className="lf-lp-cap lf-tr-info" data-testid="asm-speed-limited"><Info size={16} aria-hidden />{t('This model is long, so it can’t go slower than {value}.', { value: formatSetting('speed', view.min) })}</p>}
    </div>
  );
}
