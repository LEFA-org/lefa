import { DocPage } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Terms');
export default function Terms() {
  const t = useT();
  return (
    <DocPage title={t('Terms')} note={t('Draft — a summary of the rules we’re working to. The full terms will be published after legal review.')}>
      <h2>{t('Your work stays yours')}</h2>
      <p>{t('You keep the rights to what you post. You let Lefa show it on the service as you choose (public, followers or only you), and you can delete it any time.')}</p>
      <h2>{t('Post what you have the right to post')}</h2>
      <p>{t('Share your own builds and photos, or work you have permission to share. Don’t post copies of official sets or other people’s designs as your own. We remove content that infringes rights when it’s reported and confirmed.')}</p>
      <h2>{t('Be decent')}</h2>
      <p>{t('No harassment, hate, spam or illegal content. Reported content may be hidden while we review it, and repeated violations can close an account.')}</p>
      <h2>{t('Prices and stock')}</h2>
      <p>{t('Part prices, stock and shipping shown on Lefa come from sellers and may change. Anything we estimate is marked as an estimate.')}</p>
    </DocPage>
  );
}
