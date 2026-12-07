// Quick Create "Detail spots" (영상 연출 3.2 — 디렉터 템플릿만): 계획의 디테일 칸마다 고른 부품 묶음의 이름 · 켜기 스위치 · "Swap"(다른 묶음 고르기).
// 켜고 끄고 바꾸는 것은 그 디테일 장면만 다시 만드는 스냅샷 동작 하나 (되돌리기 한 단계 — media-scene/director setSpotOn · swapSpot). 디테일 장면에는 글자를 올리지 않는다.
// 새 Figma 프레임 없이 MLQ01의 왼쪽 칸(템플릿 아래)에 Show in the video와 같은 스위치 줄로 둔다
import { Check } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, Switch } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { detailSlots, groupKey, setSpotOn, swapSpot, type DetailGroup, type ModelFacts, type OpResult, type ProjectSnapshot } from '@api/lib/media-scene';
import '@/styles/media-director.css';

const spotLabel = (t: T, name: string | null, spot: number) => name ?? t('Detail {n}', { n: spot + 1 });
const groupLabel = (t: T, g: DetailGroup, i: number) => g.name ?? t('Group {n}', { n: i + 1 });

export function DetailSpots({ s, facts, loading, apply, onScene }: {
  s: ProjectSnapshot; facts: ModelFacts | null; loading: boolean;
  /** 스냅샷 동작 하나 (되돌리기 한 단계) — 안 되면 이유를 알린다 */
  apply: (r: OpResult) => void;
  /** 바꾼 디테일 장면의 시작 프레임 (미리보기를 거기로) */
  onScene?: (frame: number) => void;
}) {
  const t = useT();
  const [swapping, setSwapping] = useState<number | null>(null);
  const slots = detailSlots(s);
  if (!slots.length) return null;
  const done = (r: OpResult, sceneId?: string) => {
    apply(r);
    const sc = r.ok && sceneId ? r.snapshot.scenes.find((x) => x.id === sceneId) : null;
    if (sc) onScene?.(sc.startFrame);
  };
  const none = !!facts && !facts.groups.length;
  const used = new Set(slots.filter((x) => x.on && x.chosen).map((x) => groupKey(x.chosen!.targetIds)));
  const slot = swapping === null ? null : slots.find((x) => x.spot === swapping) ?? null;
  return (
    <div className="lf-stack lf-mq-spots" style={{ gap: 6 }} data-testid="detail-spots" data-ready={facts ? 'true' : 'false'}>
      <ul className="lf-mq-shows" aria-label={t('Detail spots')}>
        {slots.map((x) => (
          <li key={x.spot} className="lf-mq-spot" data-spot={x.spot} data-on={x.on ? 'true' : 'false'} data-scene={x.sceneId} data-group={x.chosen ? groupKey(x.chosen.targetIds) : ''}>
            <Switch label={x.chosen ? spotLabel(t, x.chosen.name, x.spot) : t('No detail picked')} checked={x.on} disabled={!facts || (!x.on && !x.chosen)}
              onChange={(e) => { const on = e.currentTarget.checked; const r = setSpotOn(s, x.spot, on, facts); done(r, on && r.ok ? r.snapshot.direction?.shots?.find((h) => h.id === x.shot.id)?.sceneId : undefined); }} />
            <Button size="sm" variant="ghost" disabled={!facts || !facts.groups.length} aria-label={t('Swap {name}', { name: x.chosen ? spotLabel(t, x.chosen.name, x.spot) : t('Detail {n}', { n: x.spot + 1 }) })}
              onClick={() => setSwapping(x.spot)}>{t('Swap')}</Button>
          </li>
        ))}
      </ul>
      <span className="lf-caption">
        {loading ? t('Loading the 3D model…') : none ? t('This model has no submodels or build steps to pick details from, so the video shows the whole model.')
          : t('Close-ups of parts of your model. Turn one off to skip its scene. Details never get text on top.')}
      </span>
      {slot && facts && (
        <Dialog open onOpenChange={(o) => { if (!o) setSwapping(null); }} title={t('Choose a detail')} closeLabel={t('Close')} className="lf-mq-sheet"
          description={t('Picked from the submodels or build steps in your file. The best scored come first.')}
          footer={<Button variant="secondary" onClick={() => setSwapping(null)}>{t('Cancel')}</Button>}>
          <ul className="lf-mq-spot-list" aria-label={t('Details to choose from')}>
            {facts.groups.map((g, i) => {
              const on = !!slot.chosen && groupKey(slot.chosen.targetIds) === g.key;
              return (
                <li key={g.key}>
                  <button type="button" className="lf-mq-spot-pick" aria-pressed={on} disabled={!on && used.has(g.key)} data-group={g.key}
                    onClick={() => { const r = swapSpot(s, slot.spot, g.key, facts); done(r, slot.on ? slot.sceneId : undefined); setSwapping(null); }}>
                    <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{groupLabel(t, g, i)}</b>
                      <span className="lf-caption">{t.plural(g.count, 'part')}{!on && used.has(g.key) ? ` · ${t('Already in the video')}` : ''}</span></span>
                    {on && <Check size={16} aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ul>
        </Dialog>
      )}
    </div>
  );
}
