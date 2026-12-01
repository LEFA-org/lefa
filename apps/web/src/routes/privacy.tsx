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
      </ul>
      <h2>{t('Who sees what')}</h2>
      <p>{t('Your email is never shown to other people. Private projects and files are visible only to you; that limit is enforced on our servers, not just in the page.')}</p>
      <h2>{t('AI suggestions when you import')}</h2>
      <p>{t('When you import posts, you can ask AI to sort out posts that aren’t LEGO or to group them into projects. Only when you press the button and agree, we send Google Gemini the captions of the posts you selected and one photo from each — without your account name, @mentions, location or camera details. Google uses them only to make those suggestions. You can change every suggestion, and nothing is created until you review it.')}</p>
      <h2>{t('Your copy, and leaving')}</h2>
      <p>{t('Settings › Account & privacy makes a .zip of your data — profile, projects with their versions and original files, posts, comments, parts lists and orders — that you can download for 7 days.')}</p>
      <p>{t('Deleting your account removes your login, profile, projects, posts, photos, follows, saves and parts lists right away. Your comments on other people’s work lose their text and show “Deleted account”, so replies still make sense. Order and payment records are kept for 5 years, as e-commerce law requires, with your name, phone and address removed. You can’t delete your account while a paid order is still on its way.')}</p>
      <h2>{t('Still to decide')}</h2>
      <p>{t('Where data is stored and how backups age out depend on choices we haven’t made yet. We’ll publish them here before launch.')}</p>
    </DocPage>
  );
}
