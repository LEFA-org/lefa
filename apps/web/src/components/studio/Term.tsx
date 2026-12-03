import { CircleHelp } from 'lucide-react';
import type { ReactNode } from 'react';
import { Tooltip } from '@/ui';
import { useT } from '@/lib/i18n';

/** 낯선 용어 옆의 ? — 눌러 보거나 올려 보면 한 줄 설명. 용어마다 풀이는 한곳(여기)에 */
const TIPS = {
  version: 'Every upload of the model is a new version. Older versions stay as they were, so comments on them are never lost.',
  conversion: 'Your file is checked and turned into a 3D model people can view in the browser. It takes a few minutes.',
  draft: 'Drafts are private. Nothing is shown to anyone until you publish.',
  pins: 'People can pin a comment to a single part of your 3D model.',
  feedback: 'Questions and comments people left on your work.',
} as const;
export type TermKey = keyof typeof TIPS;

export function Term({ k, children }: { k: TermKey; children: ReactNode }) {
  const t = useT();
  return (
    <span className="lf-term">{children}
      <Tooltip content={t(TIPS[k])}><span className="lf-term__tip" tabIndex={0} role="img" aria-label={t(TIPS[k])}><CircleHelp size={13} aria-hidden /></span></Tooltip>
    </span>
  );
}
