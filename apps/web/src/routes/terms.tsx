import { DocPage, rich } from '@/components/DocPage';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Terms');
export default function Terms() {
  const t = useT();
  return (
    <DocPage title={t('Terms')} note={t('Draft — a summary of the rules we’re working to. The full terms will be published after legal review.')}>
      <h2>{t('Your account')}</h2>
      <p>{t('Keep your login safe — you’re responsible for what happens under your account. Give us true information when you sign up. The minimum age to sign up is still to be decided.')}</p>
      <h2>{t('Your work stays yours')}</h2>
      <p>{t('You keep the rights to what you post. You let Lefa show it on the service as you choose (public, followers or only you), and you can delete it any time.')}</p>
      <h2>{t('Post what you have the right to post')}</h2>
      <p>{t('Share your own builds and photos, or work you have permission to share. Don’t post copies of official sets or other people’s designs as your own. We remove content that infringes rights when it’s reported and confirmed.')}</p>
      <p>{t('Each project says what others may do with it — view it, download the model file, use the instructions or parts list, build it. Respect what its creator chose. Being public isn’t permission to sell or copy it.')}</p>
      <h2>{t('Importing from other sites')}</h2>
      <p>{t('Import only posts and photos you made or have the right to share. You confirm that before anything is created, and imported items stay drafts until you publish them.')}</p>
      <h2>{t('Reports and removal')}</h2>
      <p>{rich(t('If you think something here infringes your rights, see <0>how to report a copyright problem</0>. Reported content may be hidden while we review it. You get to explain and to appeal, and we record why we decided what we did. Our decision is a decision about running this service, not a court’s.'), [(c) => <Link className="lf-link" href="/copyright">{c}</Link>])}</p>
      <h2>{t('Be decent')}</h2>
      <p>{t('No harassment, hate, spam or illegal content. Reported content may be hidden while we review it, and repeated violations can close an account.')}</p>
      <h2>{t('Prices and stock')}</h2>
      <p>{t('Lefa doesn’t sell parts. Part prices and stock shown on Lefa come from sellers such as BrickLink and may change. Anything we estimate is marked as an estimate, not a quote, and we don’t include shipping, seller minimums, fees or taxes. What you buy, and from whom, is between you and the seller.')}</p>
      <h2>{t('The service, and ending it')}</h2>
      <p>{t('We may change or pause parts of Lefa. You can delete your account any time. We may limit or close an account that breaks these terms, and we’ll say why when we can. Liability, governing law and the courts that apply are still to be decided with legal advice.')}</p>
      <h2>{t('Changes to these terms')}</h2>
      <p>{t('If we change these terms in a way that matters, we’ll tell you before it takes effect. How far ahead is still to be decided.')}</p>
    </DocPage>
  );
}
