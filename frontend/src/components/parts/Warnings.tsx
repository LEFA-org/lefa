import { Alert } from '@lefa/ui';
import { WARNING_LABEL } from '@/lib/parts';

export function Warnings({ codes }: { codes: string[] }) {
  const shown = codes.filter((c) => c !== 'estimated_prices' && WARNING_LABEL[c]);
  if (!shown.length) return null;
  return (
    <Alert tone="warning">
      <ul style={{ margin: 0, paddingLeft: 'var(--lefa-space-4)' }}>{shown.map((c) => <li key={c}>{WARNING_LABEL[c]}</li>)}</ul>
    </Alert>
  );
}
