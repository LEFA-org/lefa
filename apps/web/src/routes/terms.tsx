import { DocPage, rich } from '@/components/DocPage';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Terms');
export default function Terms() {
  const t = useT();
  return (
    <DocPage title={t('Terms')} note={t('Draft v0.2 (2026-12-03) — the rules we’re working to. Items under “Still to decide” aren’t settled yet, and the full terms will be published after legal review.')}>
      <h2>{t('About these terms')}</h2>
      <p>{rich(t('These terms are between you and whoever runs Lefa, and cover using Lefa to share LEGO builds, instructions and parts lists. How we handle your data is in the <0>privacy page</0>. By signing up or using Lefa you agree to them.'), [(c) => <Link className="lf-link" href="/privacy">{c}</Link>])}</p>

      <h2>{t('Your account')}</h2>
      <p>{t('Keep your login safe — you’re responsible for what happens under your account. Give us true information when you sign up, and keep one account per person. Tell us if you think someone else is using yours. The minimum age to sign up is still to be decided.')}</p>

      <h2>{t('Your work stays yours')}</h2>
      <p>{t('You keep the rights to what you post. You let Lefa store it, convert it (for example into a 3D view or a preview image), copy it to run and back up the service, and show it to the people you choose — public, followers or only you. That permission is for running Lefa, it isn’t exclusive, and it ends when you delete the work, except for copies that remain in backups until they are replaced.')}</p>
      <p>{t('You can delete your work or your account at any time. Your comments on other people’s work lose their text and show “Deleted account”, so replies still make sense.')}</p>

      <h2>{t('Post what you have the right to post')}</h2>
      <p>{t('Share your own builds and photos, or work you have permission to share. Don’t post copies of official sets or other people’s designs as your own. We remove content that infringes rights when it’s reported and confirmed.')}</p>
      <p>{t('Each project says what others may do with it — view it, download the model file, use the instructions or parts list, build it. Respect what its creator chose. Being public isn’t permission to sell or copy it.')}</p>

      <h2>{t('Importing from other sites')}</h2>
      <p>{t('Import only posts and photos you made or have the right to share. You confirm that before anything is created. Imported projects stay drafts until you publish them, but posts imported from Instagram are published as soon as they are created, and you can hide or delete them any time in Studio › Posts.')}</p>

      <h2>{t('Be decent')}</h2>
      <p>{t('Don’t do any of these on Lefa:')}</p>
      <ul>
        <li>{t('Harass, threaten or hate on people, or post sexual content involving minors or any other illegal content.')}</li>
        <li>{t('Post spam, ads nobody asked for, or links meant to trick people.')}</li>
        <li>{t('Pretend to be someone else, or use someone else’s account.')}</li>
        <li>{t('Try to break in, overload or get around the limits of the service, or collect other people’s data in bulk.')}</li>
        <li>{t('Sell or advertise parts, or take payment, through Lefa.')}</li>
      </ul>

      <h2>{t('Reports and removal')}</h2>
      <p>{rich(t('If you think something here infringes your rights, see <0>how to report a copyright problem</0>. Reported content may be hidden while we review it. You get to explain and to appeal, and we record why we decided what we did. Our decision is a decision about running this service, not a court’s.'), [(c) => <Link className="lf-link" href="/copyright">{c}</Link>])}</p>

      <h2>{t('Prices and stock')}</h2>
      <p>{t('Lefa doesn’t sell parts. Part prices and stock shown on Lefa come from sellers such as BrickLink and may change. Anything we estimate is marked as an estimate, not a quote, and we don’t include shipping, seller minimums, fees or taxes. What you buy, and from whom, is between you and the seller.')}</p>

      <h2>{t('LEGO and other trademarks')}</h2>
      <p>{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor, authorise or endorse Lefa. BrickLink, Rebrickable, Instagram, Google and other names belong to their owners, and Lefa isn’t affiliated with them.')}</p>

      <h2>{t('The service, and ending it')}</h2>
      <p>{t('We may change or pause parts of Lefa, and we’ll tell you ahead when a change takes something away from you. You can delete your account any time.')}</p>
      <p>{t('If something breaks these terms we may hide content, limit an account or close it, and we’ll say why and what you can do about it when we can. You can appeal. Where there’s an urgent risk to people or to the service, we may act first and explain right after.')}</p>

      <h2>{t('What we promise, and don’t')}</h2>
      <p>{t('We work to keep Lefa running and your work safe, but we offer it as it is: it may be down or have mistakes, and we can’t promise it will always be available or that nothing will be lost. Keep your own copy of work that matters — Settings › Account & privacy makes one. Where the law lets us, we aren’t responsible for losses from things beyond our control, from what other people post, or from what you buy elsewhere. Nothing here limits rights the law gives you that can’t be limited.')}</p>

      <h2>{t('Changes to these terms')}</h2>
      <p>{t('If we change these terms in a way that matters, we’ll tell you on Lefa and by email before it takes effect, and you can delete your account if you don’t agree. How far ahead is still to be decided.')}</p>

      <h2>{t('Still to decide')}</h2>
      <p>{t('These need legal advice or choices we haven’t made yet. We’ll publish them here before launch:')}</p>
      <ul>
        <li>{t('Who runs Lefa (name and address), and where to write to them.')}</li>
        <li>{t('The minimum age to sign up, and what we need from a parent or guardian under that age.')}</li>
        <li>{t('How far ahead we announce changes to these terms, and how long you have to object.')}</li>
        <li>{t('The limits of our liability, which law governs these terms, and which court handles a dispute.')}</li>
        <li>{t('How we treat people who repeatedly break these terms or infringe rights.')}</li>
      </ul>
    </DocPage>
  );
}
