import { CBT_CONFIG } from '@api/lib/cbt-config';
import { RETENTION } from '@api/lib/retention-config';
import { DocPage } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Privacy');
// 보관 기간을 고치면 lib/retention-config · docs/policies/privacy.md도 같이 고친다. 시행일 2027-01-01
export default function Privacy() {
  const t = useT();
  return (
    <DocPage title={t('Privacy Policy')}>
      <p>{t('Effective 1 January 2027')}</p>
      <p>{t('Lefa handles personal information to manage accounts, to let you post and manage your creations, to keep the service secure and to count how it is used. You choose what to make public, and you can change or delete your account information in Settings. Lefa does not sell personal information or use it for advertising.')}</p>
      <h2>{t('1. What we handle, and why')}</h2>
      <p>{t('Lefa handles what you type in or upload, what an outside service you chose passes to us, and what your browser and our servers create while you use the service.')}</p>
      <table className="lf-doc__table">
        <thead><tr><th scope="col">{t('Type of information')}</th><th scope="col">{t('What is handled')}</th><th scope="col">{t('Purpose of use')}</th></tr></thead>
        <tbody>
          <tr><td>{t('Email sign-up and sign-in')}</td><td>{t('Email address, password hash')}</td><td>{t('Checking who you are, sign-in, email confirmation, password reset')}</td></tr>
          <tr><td>{t('Sign in with Google')}</td><td>{t('Name and email address that Google provides')}</td><td>{t('Identifying your account and signing in')}</td></tr>
          <tr><td>{t('Profile details')}</td><td>{t('Name, handle, bio, country')}</td><td>{t('Identifying creators and showing public profiles')}</td></tr>
          <tr><td>{t('Recommendations for you')}</td><td>{t('Kinds of builds picked when joining')}</td><td>{t('Showing those kinds first in For you and the gallery')}</td></tr>
          <tr><td>{t('Account security and connections')}</td><td>{t('Sign-in session information, hashes of session and Litor or script connection tokens')}</td><td>{t('Keeping you signed in, checking connections and controlling access')}</td></tr>
          <tr><td>{t('Creating and posting')}</td><td>{t('Photos, videos, models, instructions, posts, comments, original and edited files, version and source information')}</td><td>{t('Editing, restoring, publishing and exporting your work')}</td></tr>
          <tr><td>{t('Personal lists')}</td><td>{t('Parts you own, buying lists, saved items, follows')}</td><td>{t('Managing your lists and seeing what you care about')}</td></tr>
          <tr><td>{t('Support and protecting rights')}</td><td>{t('Reports, appeals and inquiries, the email and attachments you send, staff action records')}</td><td>{t('Answering inquiries, checking rights, settling disputes and reviewing past actions')}</td></tr>
          <tr><td>{t('Notices')}</td><td>{t('Email address, notification settings, activity on your account and work')}</td><td>{t('Sending the activity notices you chose and required messages')}</td></tr>
        </tbody>
      </table>
      <p>{t('Lefa does not store your password as typed and never receives your Google password. You can change activity notices in Settings › Notifications. Required messages — confirming your account, telling you your data copy is ready, or actions taken on your account or work — are sent whatever those settings are.')}</p>
      <h2>{t('2. What is public, and how files are kept')}</h2>
      <p>{t('Your name, handle, bio and country (with its flag) appear on your public profile. You set your handle right after joining or when you first publish. Your account email is not shown to other users. The person you report is not told who reported them.')}</p>
      <p>{t('Private projects and files, the parts you own and your buying lists are not shown to other users. Lefa checks permission on the server for every request. Staff look at user information only as far as needed to handle reports, check rights and answer inquiries, and those actions are recorded.')}</p>
      <ul>
        <li>{t('Location, camera, date and other metadata are removed from photos and videos before they are saved.')}</li>
        <li>{t('When you crop or rotate a photo in Studio, the original and the edited copy are both kept so you can restore it. An earlier photo that has been replaced and is no longer used is deleted after about 7 days.')}</li>
        <li>{t('What Media Lab makes is kept only in your browser by default. If you apply it as a work’s cover or to its gallery, the file and the credit it carries are saved on the server with the work and kept until you delete them.')}</li>
        <li>{t('When you go from a work to Media Lab, where you were is kept in your browser for 15 minutes. It is not sent to the server.')}</li>
        <li>{t('If a Litor sync is refused because of a duplicate publish or an ownership problem, the latest refusal and the connection name are kept. They are deleted when you close the notice or a sync is accepted, and kept for 30 days at most.')}</li>
      </ul>
      <h2>{t('3. Bringing in content from elsewhere')}</h2>
      <p>{t('When you import an Instagram archive or a folder of photos, the files are kept for a while so you can review and finish. The photos you pick are copied into a project or post and managed separately from the temporary files.')}</p>
      <p>{t('Imported projects stay drafts until you publish them. Posts imported from Instagram are public as soon as you finish the review and confirm creating them. Lefa tells you who can see them on the review screen before you confirm.')}</p>
      <p>{t('A link you enter is kept as the source. For YouTube and Vimeo links our server asks the service for the video title. Pages of other links, such as Rebrickable, are not fetched.')}</p>
      <h2>{t('4. Access records and usage counts')}</h2>
      <p>{t('To analyse errors and prevent abuse, Lefa records the time of a request, the address asked for, the browser type and error details. No IP address is stored with your account or sign-in sessions. Server request and error logs are held by Cloudflare for up to 7 days and may include IP addresses. To limit how often people sign in, join and comment, a separate record holds IP addresses for about a day.')}</p>
      <p>{t('Lefa counts the following on its own servers, without outside advertising or analytics tools.')}</p>
      <ul>
        <li>{t('Visits to public pages, opening a work’s Parts tab, sign-ups, finished imports and published works')}</li>
        <li>{t('Clicks on share buttons and outside links, and parts list downloads (XML, CSV)')}</li>
        <li>{t('Opening an invite link, the invite code used to join and whether a first work was published')}</li>
        <li>{t('Whether a Media Lab result was finished and downloaded, and its file format')}</li>
        <li>{t('Name of the referring site, campaign tags (UTM), and the country code Cloudflare estimates from the IP address')}</li>
      </ul>
      <p>{t('Visitors are told apart by a one-way hash that changes every day. The original IP address and browser details are not stored with these counts. After {n} days the hash is replaced with a value that cannot be traced back. A work’s views count once per visitor per day, and the creator’s own views are left out.', { n: RETENTION.visitorDays })}</p>
      <p>{t('Creators see counts of visits and invites. Who was invited is not shown, and countries and sources with few visitors are left out. Deleting an account also deletes the counts about that user’s work.')}</p>
      <h2>{t('5. Cookies and how to manage them')}</h2>
      <table className="lf-doc__table">
        <thead><tr><th scope="col">{t('Cookie name')}</th><th scope="col">{t('What it is for')}</th></tr></thead>
        <tbody>
          <tr><td>lefa_session</td><td>{t('Keeping you signed in')}</td></tr>
          <tr><td>lefa_lang, lefa_theme</td><td>{t('Keeping your language and screen theme')}</td></tr>
          <tr><td>lefa_oauth</td><td>{t('Checking during Google sign-in that the request and the answer match')}</td></tr>
          <tr><td>lefa_invite</td><td>{t('Keeping the code of an invite link opened while signed out for up to 7 days; deleted when you join')}</td></tr>
        </tbody>
      </table>
      <p>{t('You can block or delete cookies in your browser’s privacy or site settings. Without the sign-in cookie you can read public pages but cannot sign in. Ordinary visit counting uses no cookie. Counting sign-ups through invite links uses the invite cookie above.')}</p>
      <h2>{t('6. Beta programmes')}</h2>
      <p>{t('When you ask for the open beta notice we collect your email address, how you create (optional), the screen you asked from, campaign tags, language and the time you agreed. We use them to send the notice and to see where requests come from, and keep them for {n} days from the day you agreed.', { n: CBT_CONFIG.retentionDays! })}</p>
      <p>{t('If you cancel in Manage sign-up, we stop sending the notice. The sign-up is kept apart from accounts, so deleting an account does not remove it. You can ask us to delete it earlier.')}</p>
      <p>{t('In the closed beta we record the invited email or account, who approved or removed access and when, and why it was removed. These records are kept for {n} days after the closed beta ends. If you ask for a work or profile to be made public, we keep a copy of what you chose to show and what you agreed to, such as being introduced on social media.', { n: RETENTION.cbtAfterEndDays })}</p>
      <h2>{t('7. Outside services and transfer abroad')}</h2>
      <p>{t('Lefa uses the following outside services to provide the service.')}</p>
      <table className="lf-doc__table">
        <thead><tr><th scope="col">{t('Outside service')}</th><th scope="col">{t('Work done and information involved')}</th></tr></thead>
        <tbody>
          <tr><td>Supabase</td><td>{t('Storing accounts, work information, comments and notice sign-ups in the AWS Seoul region')}</td></tr>
          <tr><td>Cloudflare</td><td>{t('Running the service, carrying network requests, storing uploaded files in the Asia-Pacific region and keeping request and error logs')}</td></tr>
          <tr><td>Cloudflare Email Routing, Google Gmail</td><td>{t('Passing on and receiving the sender’s email address, message and attachments')}</td></tr>
          <tr><td>Google</td><td>{t('Google sign-in, and delivering mail when Gmail sending is used')}</td></tr>
          <tr><td>Resend</td><td>{t('Delivering confirmation, password reset and beta notice mail using your email address and the message')}</td></tr>
        </tbody>
      </table>
      <p>{t('Account and work data in the database is stored in South Korea. Uploaded files are stored in Cloudflare’s Asia-Pacific region. While you use the service, Cloudflare, Google and Resend handle some information outside Korea, including in the United States. It is sent over encrypted connections when you use the service and kept for the periods in section 8. If you do not want this, you can stop using Lefa and delete your account.')}</p>
      <p>{t('When you enter a video link, our server asks YouTube or Vimeo for its title. When you choose to play an embedded video, your browser connects to that service, which can see the request. For YouTube we use the privacy-enhanced mode.')}</p>
      <p>{t('To look up part prices, only part numbers and colours are sent to BrickLink, and only currency codes to an exchange-rate service. Lefa does not sell parts; you can download a buying plan file and take it to BrickLink yourself.')}</p>
      <p>{t('When the law requires us to give personal information to investigators or regulators, we give only what is required, and tell you when we are allowed to.')}</p>
      <h2>{t('8. How long information is kept, and deletion')}</h2>
      <table className="lf-doc__table">
        <thead><tr><th scope="col">{t('What is kept')}</th><th scope="col">{t('How long, or when it is deleted')}</th></tr></thead>
        <tbody>
          <tr><td>{t('Your account and the content linked to it')}</td><td>{t('Deleted when you delete your account. Items you delete earlier follow the rules of that feature')}</td></tr>
          <tr><td>{t('Temporary import files')}</td><td>{t('7 days after finishing, or 30 days after the last work on an unfinished import. Deleted at once when you delete your account')}</td></tr>
          <tr><td>{t('Data copy download file')}</td><td>{t('7 days after it is made')}</td></tr>
          <tr><td>{t('Replaced earlier photos')}</td><td>{t('About 7 days after being replaced')}</td></tr>
          <tr><td>{t('Records for limiting how often things are done')}</td><td>{t('About 1 day')}</td></tr>
          <tr><td>{t('Server request and error logs')}</td><td>{t('Up to 7 days')}</td></tr>
          <tr><td>{t('Values that tell visitors apart in visit and share records')}</td><td>{t('Replaced with an untraceable value after 90 days')}</td></tr>
          <tr><td>{t('Refused sync records')}</td><td>{t('Up to 30 days')}</td></tr>
          <tr><td>{t('Open beta notice sign-ups')}</td><td>{t('180 days from the day you agreed')}</td></tr>
          <tr><td>{t('Closed beta participation records')}</td><td>{t('90 days after the closed beta ends')}</td></tr>
          <tr><td>{t('Inquiries and feedback')}</td><td>{t('1 year after they are handled')}</td></tr>
          <tr><td>{t('Reports and appeals')}</td><td>{t('3 years after they are handled')}</td></tr>
          <tr><td>{t('Staff action (audit) records')}</td><td>{t('3 years')}</td></tr>
        </tbody>
      </table>
      <p>{t('Personal information is destroyed without delay once its period ends or it is no longer needed for its purpose. Information another law requires us to keep is stored separately for that period.')}</p>
      <p>{t('Deleting your account deletes your sign-in information, profile, works, posts, photos, follows, saved items and parts lists. Comments you wrote on other people’s work lose their text, and “Deleted account” is shown as the author so replies still connect. Information deleted from live data that remains in a backup is deleted within 30 days.')}</p>
      <h2>{t('9. How personal information is protected')}</h2>
      <p>{t('Lefa protects connections with HTTPS and stores passwords and session and connection tokens as one-way hashes. Only the operator can access the service accounts and database. Access to private files is checked, and important staff actions are recorded. If personal information leaks, we tell you what happened and what we are doing, as the law requires.')}</p>
      <h2>{t('10. Your rights and those of legal guardians')}</h2>
      <p>{t('You can ask to see, correct or delete your personal information, to stop its processing, and to withdraw consent. A legal guardian can also use these rights as the law allows. If the law limits a request, we explain why.')}</p>
      <ul>
        <li>{t('In Settings › Account & privacy you can change your profile and email preferences, ask for a copy of your data or delete your account.')}</li>
        <li>{t('The data copy is a ZIP file with your profile, project versions and originals, posts, comments, parts lists, unused files and how files were made from one another.')}</li>
        <li>{t('You can make these requests in Settings › Help & support. If you cannot sign in or have no account, you can ask at the email below.')}</li>
      </ul>
      <p>{t('Only people aged 14 or over can join Lefa or ask for the open beta notice. We do not collect personal information from children under 14, and delete it without delay if we find we have.')}</p>
      <h2>{t('11. Who is responsible, and where to write')}</h2>
      <p>{t('Lefa takes questions about personal information, requests to use your rights, complaints and requests for remedy at the contact below.')}</p>
      <ul className="lf-doc__contacts">
        <li><strong>{t('Operator of the service')}</strong> {t('Shin Yujun (run as an individual)')}</li>
        <li><strong>{t('Person responsible for personal information')}</strong> {t('Shin Yujun')}</li>
        <li><strong>{t('Contact email')}</strong> <a href={`mailto:${CBT_CONFIG.contact}`}>{CBT_CONFIG.contact}</a></li>
      </ul>
      <h2>{t('12. Help and dispute mediation for privacy violations')}</h2>
      <ul className="lf-doc__contacts">
        <li><a href="https://privacy.kisa.or.kr" target="_blank" rel="noreferrer">{t('Personal Information Infringement Report Center · call 118')}</a></li>
        <li><a href="https://www.kopico.go.kr" target="_blank" rel="noreferrer">{t('Personal Information Dispute Mediation Committee · 1833-6972')}</a></li>
      </ul>
      <h2>{t('13. Changes to this policy')}</h2>
      <p>{t('When Lefa changes this policy, the changes are posted on this page. Changes that matter for your rights are announced before they take effect.')}</p>
    </DocPage>
  );
}
