// "Which side is the front?" (영상 연출 3.1-3): 모델의 네 면 중 앞을 고른다 → direction.frontYawDeg (setFrontYaw — 되돌리기 · 자동 저장에 들어간다).
// 시작(hero) 각도가 그 면의 3/4로 돈다 (heroAzimuth — 미리보기와 내보내기가 같은 evaluate). Quick Create와 편집기 Camera 패널이 같이 쓴다
import { Chip } from '@/ui';
import { useT } from '@/lib/i18n';
import { FRONT_SIDES, frontSideOf, type FrontSide } from '@api/lib/media-quick';
import type { ProjectSnapshot } from '@api/lib/media-scene';

const SIDE_NAME: Record<FrontSide, string> = { front: 'Front', right: 'Right', back: 'Back', left: 'Left' };

export function FrontPicker({ snapshot, onPick, labelledBy, className = 'lf-mq-chips' }: {
  snapshot: ProjectSnapshot; onPick: (side: FrontSide) => void;
  /** 이 무리를 부르는 제목의 id */
  labelledBy: string; className?: string;
}) {
  const t = useT(); const now = frontSideOf(snapshot);
  const unset = snapshot.direction?.frontYawDeg == null; // 아직 안 골랐다면 지금 보이는 면(Front)을 눌러도 "이 면이 맞다"로 남는다
  return (
    <div className={className} role="group" aria-labelledby={labelledBy} data-testid="front-picker" data-front={now ?? ''}>
      {FRONT_SIDES.map((side) => (
        <Chip key={side} selected={now === side} aria-pressed={now === side} data-side={side} onClick={() => { if (now !== side || unset) onPick(side); }}>{t.ctx(SIDE_NAME[side], 'side')}</Chip>
      ))}
    </div>
  );
}

/** 휴대폰 줄에 보이는 지금 값 */
export const frontSideName = (t: ReturnType<typeof useT>, s: ProjectSnapshot) => { const n = frontSideOf(s); return n ? t.ctx(SIDE_NAME[n], 'side') : '—'; };
