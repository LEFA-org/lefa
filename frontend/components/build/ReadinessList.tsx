import { describeCheck, READINESS_HELP, READINESS_LABEL, READINESS_ORDER } from '@/lib/build';
import type { ReadinessCheck } from '@/lib/types';
import './build.css';

type Check = Pick<ReadinessCheck, 'kind' | 'state' | 'source' | 'reviewed'> & { notes?: string };

/**
 * One row per readiness check, each with its own wording and tone. Missing checks render as
 * 미확인 — never as passed — and there is deliberately no overall "인증" badge.
 */
export function ReadinessList({ checks, showNotes = false }: { checks: Check[]; showNotes?: boolean }) {
  const byKind = new Map(checks.map((c) => [c.kind, c]));
  return (
    <ul className="bld-readiness" aria-label="Build Ready 항목별 검사">
      {READINESS_ORDER.map((kind) => {
        const c = byKind.get(kind) ?? { kind, state: kind === 'physical_build' ? 'unverified' : 'unknown', source: 'system' as const, reviewed: false };
        const d = describeCheck(c);
        return (
          <li key={kind}>
            <span className="bld-readiness__label" title={READINESS_HELP[kind]}>{READINESS_LABEL[kind]}</span>
            <span className={`bld-readiness__state bld-tone--${d.tone}`}>{d.text}</span>
            {showNotes && c.notes && <span className="bld-readiness__note">{c.notes}</span>}
          </li>
        );
      })}
    </ul>
  );
}
