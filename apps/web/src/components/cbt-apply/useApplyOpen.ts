// 신청이 열려 있는가 (홈에서 신청으로 들어가는 길을 보일지). 스위치(CBT_APPLY_ENABLED)가 꺼져 있으면 화면 데이터가 404라서 아무것도 보이지 않는다 — 옛 화면은 그대로
import { useEffect, useState } from 'react';
import type { load } from '@api/loaders/cbt-apply';
import { decode, type Envelope } from '@api/wire';
import { loadUrl, type Loaded } from '@/lib/api';

export function useApplyOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(loadUrl('cbt-apply', new URL('/apply', location.origin), {}), { credentials: 'same-origin' })
      .then(async (r) => decode<Envelope<Loaded<typeof load>>>(await r.text()))
      .then((env) => { if (live && 'data' in env && env.data.open) setOpen(true); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  return open;
}
