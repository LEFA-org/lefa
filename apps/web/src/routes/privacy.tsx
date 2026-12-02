import { DocPage } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Privacy');
export default function Privacy() {
  const t = useT();
  return (
    <DocPage title={t('Privacy')} note={t('Draft — a summary of how Lefa handles your data. The full policy will be published after legal review.')}>
      <h2>{t('What we keep')}</h2>
      <ul>
        <li>{t('Your email and a hashed password (we never store the password itself), to sign you in.')}</li>
        <li>{t('Your name, handle and bio — shown on your public profile.')}</li>
        <li>{t('Sign-in sessions, to keep your account secure. Session tokens are stored only as hashes.')}</li>
        <li>{t('What you upload — photos, models and comments — to run the service.')}</li>
        <li>{t('The parts you add to My parts and your Wanted Lists, visible only to you.')}</li>
        <li>{t('If you sign in with Google, the name and email Google gives us. We don’t get your Google password.')}</li>
        <li>{t('Reports you send, appeals and support requests, with the email you give us. People you report never see who reported them.')}</li>
        <li>{t('Tokens that connect Litor or scripts to your account, stored only as hashes.')}</li>
        <li>{t('A record of staff actions on reports, rights checks and accounts (an audit log), so that decisions can be traced.')}</li>
      </ul>
      <h2>{t('What we don’t keep')}</h2>
      <ul>
        <li>{t('Your IP address isn’t stored with your account or your sessions.')}</li>
        <li>{t('To limit abuse (sign-in attempts, sign-ups, comments) your IP address is held in short-lived counters, which are cleared after about a day.')}</li>
        <li>{t('Views are counted once per visitor per day using a one-way hash that changes every day. We store no IP address or browser details for it, and your own views of your work aren’t counted.')}</li>
        <li>{t('Photos you upload lose their location and camera details (EXIF and similar) before they are saved.')}</li>
        <li>{t('We don’t use advertising cookies or third-party analytics. One cookie keeps you signed in and another remembers your language; signing in with Google sets one more, only while you sign in.')}</li>
      </ul>
      <h2>{t('Importing from other places')}</h2>
      <p>{t('When you import an Instagram archive or a folder of photos, the files are kept temporarily so you can review and finish. They are deleted 7 days after the import finishes, or 30 days after you last touched an import you didn’t finish, and right away if you delete your account. The photos you choose to import are copied into your own projects and posts; nothing is published until you say so.')}</p>
      <h2>{t('Parts and prices')}</h2>
      <p>{t('To estimate prices we ask BrickLink about part numbers and colours only — never anything about you. Lefa doesn’t sell parts; a buy plan is a file you take to BrickLink yourself.')}</p>
      <h2>{t('Who sees what')}</h2>
      <p>{t('Your email is never shown to other people. Private projects and files are visible only to you; that limit is enforced on our servers, not just in the page.')}</p>
      <h2>{t('AI suggestions when you import')}</h2>
      <p>{t('When you import posts, you can ask AI to sort out posts that aren’t LEGO or to group them into projects. Only when you press the button and agree, we send Google Gemini the captions of the posts you selected and one photo from each — without your account name, @mentions, location or camera details. Google uses them only to make those suggestions. You can change every suggestion, and nothing is created until you review it.')}</p>
      <h2>{t('Your copy, and leaving')}</h2>
      <p>{t('Settings › Account & privacy makes a .zip of your data — profile, projects with their versions and original files, posts, comments, parts lists and orders — that you can download for 7 days.')}</p>
      <p>{t('Deleting your account removes your login, profile, projects, posts, photos, follows, saves and parts lists right away. Your comments on other people’s work lose their text and show “Deleted account”, so replies still make sense. Order and payment records are kept for 5 years, as e-commerce law requires, with your name, phone and address removed. You can’t delete your account while a paid order is still on its way.')}</p>
      <h2>{t('How long we keep things')}</h2>
      <ul>
        <li>{t('Import files: 7 days after an import finishes, 30 days if you never finish it.')}</li>
        <li>{t('Your data download: 7 days.')}</li>
        <li>{t('Rate-limit counters: about a day.')}</li>
        <li>{t('Your account data: until you delete your account, then removed right away (see above).')}</li>
        <li>{t('Audit log, report and appeal records, and backups: not decided yet (see below).')}</li>
      </ul>
      <h2>{t('Still to decide')}</h2>
      <p>{t('These depend on choices we haven’t made yet. We’ll publish them here before launch:')}</p>
      <ul>
        <li>{t('Where data is stored, and whether any of it moves to another country (storage provider, and Google Gemini if AI suggestions are switched on).')}</li>
        <li>{t('How long backups, the audit log, and report and appeal records are kept after an account is deleted.')}</li>
        <li>{t('The minimum age to sign up, and what we need from a parent or guardian under that age.')}</li>
        <li>{t('Who to contact about your data, and how we answer requests to see, fix or delete it.')}</li>
      </ul>
    </DocPage>
  );
}
