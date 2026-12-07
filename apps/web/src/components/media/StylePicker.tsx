// 스타일 고르기 (영상 연출 계획 3.3): Quick Create의 "Style" 줄 — 여섯 칩 + None, 고른 것의 한 줄 설명, "What this changes"(실제로 바뀌는 설정).
// 작품에서 고른 제안에는 "Suggested". 고르면 바로 입히고(되돌리기 토스트), 사람이 바꿔 둔 배경 · 조명을 스타일이 바꿀 때만 먼저 묻는다 (StyleAskDialog).
// 이름 · 설명 · 설정 줄 모두 영어가 키이고 ko/ja로 옮긴다 (i18n media-style)
import { useState } from 'react';
import { Button, Chip, Dialog } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { BG_NAME } from '@/lib/media/labels';
import { LIGHTING_LABEL } from '@/components/media/editor/LightingControls';
import { STYLES, applyStyle, findStyle, styleChanges, styleConflicts, styleOf, type StyleChange, type StyleConflict, type StyleSlug } from '@api/lib/media-scene/style';
import type { OpResult, ProjectSnapshot } from '@api/lib/media-scene';
import '@/styles/media-style.css';

const pct = (x: number) => Math.round(x * 100);
/** 스타일이 바꾸는 설정 (사람이 읽는 문장들) */
export function changeLines(t: T, c: StyleChange): string[] {
  switch (c.kind) {
    case 'background': return [t('Background: {name}', { name: t(BG_NAME[c.background]) })];
    case 'lighting': return [t('Light: {name} at {n}%', { name: t(LIGHTING_LABEL[c.preset]), n: pct(c.intensity) })];
    case 'text': return [t('Title {title} px, second line {sub} px, details {detail} px', { title: c.title, sub: c.sub, detail: c.detail })];
    case 'camera': return [
      c.orbit === 1 ? t('The camera turns as fast as the template') : t('The camera turns at {n}% of the template speed', { n: pct(c.orbit) }),
      ...(c.elevationDeg > 0 ? [t('The camera sits {n}° higher', { n: c.elevationDeg })] : c.elevationDeg < 0 ? [t('The camera sits {n}° lower', { n: -c.elevationDeg })] : []),
      t('The model fills {n}% of the safe area', { n: pct(c.fill) }),
    ];
    case 'rhythm': return c.moodWeight > 1 ? [t('Build and explode scenes get longer')] : c.moodWeight < 1 ? [t('Build and explode scenes get shorter')] : [];
    case 'transition': return [c.lastDissolveS ? t('Hard cuts, with a short dissolve into the last scene') : t('Hard cuts between scenes')];
  }
}

/** 칩 + 설명 + "What this changes". suggested = 작품에서 고른 스타일 (없으면 표시하지 않는다) */
export function StylePicker({ snapshot, suggested, onPick, labelledBy }: { snapshot: ProjectSnapshot; suggested: StyleSlug | null; onPick: (slug: StyleSlug | null) => void; labelledBy?: string }) {
  const t = useT();
  const now = styleOf(snapshot); const cur = findStyle(now);
  return (
    <div className="lf-style" data-testid="style-picker" data-style={now ?? 'none'}>
      <div className="lf-style__chips" role="group" {...(labelledBy ? { 'aria-labelledby': labelledBy } : { 'aria-label': t.ctx('Style', 'video') })}>
        {STYLES.map((x) => (
          <Chip key={x.slug} selected={now === x.slug} onClick={() => onPick(x.slug)} data-style={x.slug}>
            {t(x.name)}{suggested === x.slug && <span className="lf-style__tag">{t('Suggested')}</span>}
          </Chip>
        ))}
        <Chip selected={!now} onClick={() => onPick(null)} data-style="none">{t('None')}</Chip>
      </div>
      <p className="lf-caption lf-style__desc">{cur ? t(cur.description) : t('The template’s own light, background, text sizes, camera and timing.')}</p>
      {now && (
        <div className="lf-style__changes">
          <b className="lf-style__h">{t('What this changes')}</b>
          <ul>{styleChanges(now).flatMap((c) => changeLines(t, c)).map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** 스타일 입히기: 사람이 바꿔 둔 배경 · 조명을 바꿀 때만 묻고, 아니면 바로 (되돌리기 토스트는 부르는 쪽) */
export function useStylePick(snapshot: ProjectSnapshot, run: (op: (x: ProjectSnapshot) => OpResult) => OpResult, done: (slug: StyleSlug | null) => void) {
  const [ask, setAsk] = useState<{ slug: StyleSlug | null; conflicts: StyleConflict[] } | null>(null);
  const apply = (slug: StyleSlug | null, replaceCustom: boolean) => {
    const r = run((x) => applyStyle(x, slug, { replaceCustom }));
    setAsk(null);
    if (r.ok) done(slug);
  };
  const pick = (slug: StyleSlug | null) => {
    if (slug === styleOf(snapshot)) return;
    const conflicts = styleConflicts(snapshot, slug);
    if (conflicts.length) setAsk({ slug, conflicts }); else apply(slug, false);
  };
  const dialog = ask ? <StyleAskDialog slug={ask.slug} conflicts={ask.conflicts} onKeep={() => apply(ask.slug, false)} onReplace={() => apply(ask.slug, true)} onCancel={() => setAsk(null)} /> : null;
  return { pick, dialog };
}
function StyleAskDialog({ slug, conflicts, onKeep, onReplace, onCancel }: { slug: StyleSlug | null; conflicts: StyleConflict[]; onKeep: () => void; onReplace: () => void; onCancel: () => void }) {
  const t = useT();
  const style = findStyle(slug); const name = style ? t(style.name) : t('None');
  const what = conflicts.length === 2 ? t('You set the background and lighting yourself.') : conflicts[0] === 'background' ? t('You set the background yourself.') : t('You set the lighting yourself.');
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCancel(); }} size="sm" title={slug ? t('Use {name} for everything?', { name }) : t('Go back to the template look?')} closeLabel={t('Close')}
      description={<>{what} {slug ? t('Keep yours, or use the style’s for those too?') : t('Keep yours, or use the template’s for those too?')}</>}
      footer={<>
        <Button variant="secondary" onClick={onCancel}>{t('Cancel')}</Button>
        <Button variant="secondary" onClick={onReplace}>{slug ? t('Use the style’s') : t('Use the template’s')}</Button>
        <Button variant="primary" onClick={onKeep}>{t('Keep mine')}</Button>
      </>} />
  );
}
