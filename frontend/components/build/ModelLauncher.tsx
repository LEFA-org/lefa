'use client';
import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import { Alert } from '@lefa/ui';
import './build.css';

// three.js is only downloaded after the user asks for 3D (protects low-end mobile).
const ModelViewer = dynamic(() => import('./ModelViewer'), {
  ssr: false,
  loading: () => <div className="bld-viewer"><div className="bld-viewer__overlay">3D 뷰어를 준비하는 중…</div></div>,
});

export function ModelLauncher({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((m: string) => setError(m), []);

  if (error) {
    return (
      <Alert tone="warning">
        {error} 갤러리 사진과 설명서는 그대로 볼 수 있어요.
      </Alert>
    );
  }
  if (!open) {
    return (
      <div className="lefa-row">
        <button type="button" className="lefa-btn lefa-btn--secondary" onClick={() => setOpen(true)}>3D로 보기</button>
        <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>데이터를 내려받아요. 저사양 기기에서는 느릴 수 있어요.</span>
      </div>
    );
  }
  return <ModelViewer url={url} onError={onError} />;
}
