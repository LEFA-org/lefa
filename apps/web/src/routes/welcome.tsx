// 가입 바로 뒤 (Google 첫 로그인도): 관심 분류를 고른다 — For you · 추천 갤러리가 이 분류를 먼저 보여 준다. 넘겨도 된다
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { saveInterests } from '@/actions/settings';
import { InterestChips } from '@/components/InterestPicker';
import { Logo } from '@/components/Logo';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { Button } from '@/ui';
import type { load } from '@api/loaders/welcome';

export const clientLoader = apiClientLoader<typeof load>('welcome');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Welcome');

export default function Welcome() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT();
  const [value, setValue] = useState<string[]>(d.interests);
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const go = async (which: 'save' | 'skip') => { setBusy(which); await saveInterests(which === 'save' ? value : [], d.next).finally(() => setBusy(null)); };
  return (
    <div className="lf-auth__card" style={{ maxWidth: 520 }}>
      <Logo />
      <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Welcome, {name}! What do you like to build?', { name: d.name })}</h1>
      <p className="lf-muted" style={{ fontSize: 14 }}>{t('Pick a few. Your feed and the gallery show these first — you can change them any time in Settings.')}</p>
      <InterestChips categories={d.categories} value={value} onChange={setValue} />
      <div className="lf-stack" style={{ gap: 8, marginTop: 8 }}>
        <Button variant="primary" size="lg" fullWidth disabled={!value.length || busy === 'skip'} loading={busy === 'save'} onClick={() => go('save')}>
          {value.length ? t('Continue with {n}', { n: value.length }) : t('Pick at least one')}
        </Button>
        <Button variant="ghost" size="lg" fullWidth disabled={busy === 'save'} loading={busy === 'skip'} onClick={() => go('skip')}>{t('Skip for now')}</Button>
      </div>
    </div>
  );
}
