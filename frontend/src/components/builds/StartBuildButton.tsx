import { Button, ButtonLink } from '@lefa/ui';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Link } from '@/components/Link';
import { useSession } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';

/** Starts (or resumes — one open session per release) a build session and opens Build Mode. */
export function StartBuildButton({ releaseId, planId, label = '설명서 보며 조립하기', variant = 'primary', size }: {
  releaseId: string; planId?: string; label?: string; variant?: 'primary' | 'secondary'; size?: 'sm' | 'lg';
}) {
  const { me } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!me) {
    return <ButtonLink as={Link} href={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} variant={variant} size={size}>로그인하고 {label}</ButtonLink>;
  }
  return (
    <span className="lefa-stack" style={{ gap: 'var(--lefa-space-1)' }}>
      <Button variant={variant} size={size} disabled={busy} onClick={async () => {
        setBusy(true); setError(null);
        try {
          const r = await apiFetch<{ session: { id: string } }>('/build-sessions', { body: { releaseId, ...(planId && { planId }) } });
          navigate(`/workshop/builds/${r.session.id}`);
        } catch (e) { setError(errorText(e)); setBusy(false); }
      }}>{label}</Button>
      {error && <span className="bld-tone--danger" role="alert" style={{ fontSize: 'var(--lefa-text-sm)' }}>{error}</span>}
    </span>
  );
}
