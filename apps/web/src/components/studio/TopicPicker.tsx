// 표현 목적 (S02, 선택 · 여러 개): 항목마다 무엇을 뜻하는지 적고, 몇 개 골랐는지 말한다. 저장 값은 그대로 (WORK_TOPICS의 순서대로)
import { useId } from 'react';
import { Checkbox } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { WORK_TOPICS, type WorkTopic } from '@api/lib/creator-space-config';

const HINT: Record<WorkTopic, string> = {
  story: 'Conveys a scene or a feeling',
  technique: 'Shows the structure and how it’s built',
  world: 'Characters and places connect',
  photo: 'Staged with lighting and backdrops',
  wip: 'Still being built',
  view3d: 'Best seen by turning it in 3D',
  promo: 'Made to promote something. It isn’t a topic filter in Explore',
};

export function TopicPicker({ value, onChange }: { value: string[]; onChange: (topics: string[]) => void }) {
  const t = useT(); const id = useId();
  const toggle = (key: string) => onChange(WORK_TOPICS.map(([k]) => k).filter((k) => (k === key ? !value.includes(k) : value.includes(k))));
  return (
    <div role="group" aria-labelledby={id}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
        <span id={id} className="lf-se__label">{t('Purpose (optional · pick any)')}</span>
        <span className="lf-caption" role="status">{value.length ? t('{n} chosen', { n: value.length }) : t('Nothing chosen')}</span>
      </div>
      <p className="lf-caption">{t('Explore uses these for its topic filter. You can publish without choosing any.')}</p>
      <ul className="lf-wk__topics">
        {WORK_TOPICS.map(([k, label]) => (
          <li key={k} data-on={value.includes(k) || undefined}>
            <Checkbox checked={value.includes(k)} onChange={() => toggle(k)} aria-label={t(label)} aria-describedby={`${id}-${k}`}
              label={<span className="lf-wk__topic"><b>{t(label)}</b><span id={`${id}-${k}`} className="lf-caption">{t(HINT[k])}</span></span>} />
          </li>
        ))}
      </ul>
    </div>
  );
}
