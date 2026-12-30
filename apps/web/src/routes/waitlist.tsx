// P04 /waitlist: 직접 들어오는 신청 화면. ?entry= 로 어느 화면에서 왔는지 (없으면 direct)
import { useLoaderData, useSearchParams } from 'react-router';
import { Tag } from 'ultima-ds';
import { LinkButton } from '@/components/LinkButton';
import { WaitlistForm, type WaitlistEntry } from '@/components/waitlist/WaitlistForm';
import { WaitlistShell } from '@/components/waitlist/WaitlistShell';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/waitlist';

export const loader = apiLoader<typeof load>('waitlist');
export const meta = () => title('Open Beta alert');

const ENTRIES: readonly WaitlistEntry[] = ['home', 'work', 'creator', 'direct'];

export default function Waitlist() {
  const info = useLoaderData<typeof loader>();
  const [sp] = useSearchParams();
  const t = useT();
  const entry = ENTRIES.find((e) => e === sp.get('entry')) ?? 'direct';
  return (
    <WaitlistShell betaUrl={info.betaUrl} contact={info.contact}>
      <WaitlistForm entry={entry} info={info}
        header={(
          <div className="lf-wlhead">
            {info.phase === 'CBT' && <Tag color="brand" dot>{t('Closed beta in progress')}</Tag>}
            <h1>{t('Open Beta alert')}</h1>
            <p>{t('We’ll email you when the Open Beta, open to everyone, starts.')}</p>
          </div>
        )}
        done={<LinkButton href="/" variant="primary" size="lg" full>{t('Go to the Lefa home')}</LinkButton>} />
    </WaitlistShell>
  );
}
