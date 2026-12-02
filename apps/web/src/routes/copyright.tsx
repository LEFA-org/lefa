import { DocPage } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Copyright');
export default function Copyright() {
  const t = useT();
  return (
    <DocPage title={t('Copyright')} note={t('Draft — how reports about copyright work on Lefa. Times, wording and legal details will be set after legal review.')}>
      <h2>{t('Report a copyright problem')}</h2>
      <p>{t('If you own the rights to something, or act for the owner, and you think a project, post, photo or comment here infringes them, use the Report button on it (you need a Lefa account) and choose “Copyright or stolen work”. Please add the details below in the note:')}</p>
      <ul>
        <li>{t('What your original work is — a link, when it was published, or a registration.')}</li>
        <li>{t('Where on Lefa the content you’re reporting is (its address).')}</li>
        <li>{t('Why you think it infringes.')}</li>
        <li>{t('How to reach you, and, if you act for the owner, that you’re allowed to.')}</li>
        <li>{t('A statement that what you’re telling us is true.')}</li>
      </ul>
      <h2>{t('What happens next')}</h2>
      <ol>
        <li>{t('Reports are private. Reports about the same thing are put together in one line for our team.')}</li>
        <li>{t('Our team takes it up, looks at it, and either acts on it or dismisses it.')}</li>
        <li>{t('If we act, the content is hidden from everyone but its owner, and the owner is told why.')}</li>
        <li>{t('The owner can appeal once. If we accept the appeal, the content comes back.')}</li>
        <li>{t('Staff actions are written to a log so that decisions can be traced.')}</li>
      </ol>
      <h2>{t('If your own work is reported')}</h2>
      <p>{t('If your work is hidden, you’ll see a notice on it with the reason, and we notify you by email too. You can appeal once. If we decide you did nothing wrong, the work comes back.')}</p>
      <h2>{t('Good to know')}</h2>
      <ul>
        <li>{t('Our decision is a decision about running this service. It isn’t a court’s decision or an official certification.')}</li>
        <li>{t('Please don’t report work you know isn’t infringing. Our team can see how often a person’s reports are dismissed.')}</li>
      </ul>
      <h2>{t('Still to decide')}</h2>
      <ul>
        <li>{t('How quickly we act on a report, and how long the owner has to appeal.')}</li>
        <li>{t('Whether, and how, the person who reported is told what we decided.')}</li>
        <li>{t('How we treat people who infringe repeatedly.')}</li>
        <li>{t('An address for rights holders who don’t have a Lefa account.')}</li>
        <li>{t('The exact wording and steps the law requires where Lefa is offered.')}</li>
      </ul>
    </DocPage>
  );
}
