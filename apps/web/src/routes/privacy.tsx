import { CBT_CONFIG } from '@api/lib/cbt-config';
import { DocPage, rich } from '@/components/DocPage';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Privacy');
export default function Privacy() {
  const t = useT();
  return (
    <DocPage title={t('Privacy')} note={t('Draft v0.5 (2026-12-04) — how Lefa handles your data today. It hasn’t been through legal review yet: items under “Still to decide” aren’t settled, and the full policy will be published after that review.')}>
      <h2>{t('About this policy')}</h2>
      <p>{t('This explains what personal information Lefa handles, why, for how long, who else touches it, and how you stay in control. It describes the service as it works now; if that changes in a way that matters, we update this page and tell you before it takes effect.')}</p>

      <h2>{t('What we keep, and why')}</h2>
      <ul>
        <li>{t('Your email and a hashed password (we never store the password itself) — to sign you in, and to send the mail you need: confirming your email, resetting a password, telling you your data download is ready.')}</li>
        <li>{t('Your name, handle, bio and country — shown on your public profile (the country with its flag). Your handle is only chosen when you first publish.')}</li>
        <li>{t('The kinds of builds you like, picked when you join — to show those first in For you and the gallery. Nothing else is hidden.')}</li>
        <li>{t('Sign-in sessions, to keep your account secure. Session tokens are stored only as hashes.')}</li>
        <li>{t('If you sign in with Google, the name and email Google gives us. We don’t get your Google password.')}</li>
        <li>{t('What you upload — photos, models, instructions and comments — to run the service. Private ones are visible only to you.')}</li>
        <li>{t('When you crop or turn a photo in Studio, the original is kept next to the edited copy so you can restore it.')}</li>
        <li>{t('When you apply a Media Lab result to a work as its cover or a gallery photo, the file is saved with the work and stays until you remove it. Any credit line it carries goes with it.')}</li>
        <li>{t('A photo that an edited copy or a newer result replaces is deleted from our servers after about 7 days.')}</li>
        <li>{t('When you download your data, it includes files you haven’t used anywhere yet, and which file was made from which.')}</li>
        <li>{t('When you open Media Lab from a work, where you were on that work is remembered only in your browser, for 15 minutes. We don’t receive it.')}</li>
        <li>{t('The parts you add to My parts and your Wanted Lists, visible only to you.')}</li>
        <li>{t('Reports you send, appeals and support requests, with the email you give us. People you report never see who reported them.')}</li>
        <li>{t('Tokens that connect Litor or scripts to your account, stored only as hashes.')}</li>
        <li>{t('When a Sync from Litor is refused — someone was ahead on your work, or the work isn’t yours — the last refusal and the name of the connection that sent it (such as “Litor on …”), so we can show it to you. It’s removed after 30 days, when a Sync goes through, or when you dismiss it.')}</li>
        <li>{t('A record of staff actions on reports, rights checks and accounts (an audit log), so that decisions can be traced.')}</li>
        <li>{t('Server logs of requests and errors — time, the address requested, your browser type and error details, but no IP address (requests reach our servers through Cloudflare) — to fix problems and spot abuse.')}</li>
        <li>{t('Notification mail about activity on your work, only the kinds you leave on in Settings › Notifications. Mail about an action taken on your account or work is always sent.')}</li>
      </ul>
      <p>{t('We collect this from you directly, from Google when you choose it, and from what your browser sends when you use the site. We use it only to run Lefa — not to advertise, and we don’t sell it.')}</p>

      <h2>{t('What we don’t keep')}</h2>
      <ul>
        <li>{t('Your IP address isn’t stored with your account or your sessions.')}</li>
        <li>{t('To limit abuse (sign-in attempts, sign-ups, comments) your IP address is held in short-lived counters, which are cleared after about a day.')}</li>
        <li>{t('Views are counted once per visitor per day using a one-way hash that changes every day. We store no IP address or browser details for it, and your own views of your work aren’t counted.')}</li>
        <li>{t('Photos and videos you upload lose their location, camera details and dates (EXIF and similar) before they are saved.')}</li>
        <li>{t('We don’t use advertising cookies or third-party analytics.')}</li>
      </ul>

      <h2>{t('Counting visits, sign-ups and shares')}</h2>
      <p>{t('We count a few things people do on Lefa ourselves, on our own servers — no outside analytics or advertising service sees them:')}</p>
      <ul>
        <li>{t('Visits to public pages, such as the home page, works, posts and profiles, and opening a work’s Parts tab.')}</li>
        <li>{t('Sign-ups, finished imports and works being published.')}</li>
        <li>{t('Clicks on share buttons, and on links that lead to other sites, such as a creator’s shop.')}</li>
        <li>{t('Downloads of a work’s parts list, as a BrickLink Wanted List (XML) or a CSV file.')}</li>
        <li>{t('Opening a creator’s invite link, and which invite link a new account was made through. The creator sees only how many people opened it, signed up and published a first work — never who.')}</li>
        <li>{t('In Media Lab, when an image or video you make is finished and when you download it — only that it happened and the file format, never the file itself, which stays in your browser.')}</li>
        <li>{t('Where a visit came from: the website that sent you (only its name, never the full address) or the campaign named in the link you followed (its utm tags).')}</li>
        <li>{t('Your country, as a two-letter code that Cloudflare works out from your IP address. We don’t store the IP address.')}</li>
      </ul>
      <p>{t('To tell visitors apart without a cookie, each visit is marked with a one-way hash that changes every day, so one day’s visits can’t be linked to the next. No IP address or browser details are stored with it, and your own visits to your own work aren’t counted. We use these counts to show creators how people find their work and to improve Lefa — never for advertising, and we don’t sell or share them. When we show them to creators, countries and sources with only a few visitors are left out. Deleting your account deletes the counts about your work.')}</p>

      <h2>{t('Cookies')}</h2>
      <ul>
        <li>{t('lefa_session keeps you signed in.')}</li>
        <li>{t('lefa_lang remembers your language, and lefa_theme your light or dark choice.')}</li>
        <li>{t('lefa_oauth is set only while you sign in with Google, to make sure the answer comes back to you.')}</li>
        <li>{t('lefa_invite is set when you open a creator’s invite link while signed out. It holds only the link’s code, for up to 7 days, so your sign-up can be counted for that link, and it’s removed when you sign up.')}</li>
      </ul>
      <p>{t('You can block or delete cookies in your browser. Without lefa_session you can browse but not sign in. Counting visits doesn’t use a cookie.')}</p>

      <h2>{t('Importing from other places')}</h2>
      <p>{t('When you import an Instagram archive or a folder of photos, the files are kept temporarily so you can review and finish. They are deleted 7 days after the import finishes, or 30 days after you last touched an import you didn’t finish, and right away if you delete your account. The photos you choose to import are copied into your own projects and posts. Projects stay drafts until you publish them, but posts imported from Instagram are published as soon as they are created — the review step tells you so before you confirm. If you paste a link, we keep it as the source. For a YouTube or Vimeo link our server asks that site for the video’s title; for other links, such as Rebrickable, we don’t fetch the page.')}</p>

      <h2>{t('AI suggestions when you import')}</h2>
      <p>{t('When you import posts, you can ask AI to sort out posts that aren’t LEGO or to group them into projects. Only when you press the button and agree, we send Google Gemini the captions of the posts you selected and one photo from each — without your account name, @mentions, location or camera details. Google uses them only to make those suggestions. You can change every suggestion, and nothing is created until you review it. This is off unless we switch it on.')}</p>

      <h2>{t('Parts and prices')}</h2>
      <p>{t('To estimate prices we ask BrickLink about part numbers and colours only — never anything about you — and a currency-rate service about currency codes only. Lefa doesn’t sell parts; a buy plan is a file you take to BrickLink yourself.')}</p>

      <h2>{t('Open Beta alerts and the closed beta')}</h2>
      <ul>
        <li>{t('If you ask for the Open Beta alert, we keep your email, how you build (only if you choose it), where on Lefa you signed up, the campaign tags in the link you followed, your language, and when you agreed. We use them only for the alert and to see which pages bring sign-ups. You don’t need an account.')}</li>
        <li>{t('You can cancel from Manage sign-up at any time, and we stop emailing you. The address is deleted when the {n} days from your agreement end.', { n: CBT_CONFIG.retentionDays! })}</li>
        <li>{t('The alert isn’t tied to an account, so deleting an account doesn’t remove it. Write to us if you want it deleted sooner.')}</li>
        <li>{t('For closed beta testers we record the invited email or account, who approved or removed access, and when. A reason for removing access goes to our staff log.')}</li>
        <li>{t('When you ask to make a work or creator profile public during the closed beta, we keep a copy of exactly what you chose to show and the permissions you gave, such as featuring it on our social media.')}</li>
      </ul>

      <h2>{t('Who else handles your data')}</h2>
      <p>{t('We don’t sell your data or give it to others for their own use. These services handle it for us, only to run Lefa:')}</p>
      <ul>
        <li>{t('Amazon Web Services (United States, Virginia) — the servers where Lefa and its database run, so everything you give us is stored there.')}</li>
        <li>{t('Cloudflare (United States and other places it operates) — carries traffic between your browser and our servers.')}</li>
        <li>{t('Cloudflare Email Routing — if you write to our support address, it passes your email address and message, including attachments, on to our inbox at Google (Gmail).')}</li>
        <li>{t('Google — sign-in with Google, and email delivery once we switch on sending through Gmail. Google Gemini only for AI suggestions, if switched on.')}</li>
        <li>{t('Resend (United States) — delivers the emails we send you, such as sign-up confirmation, password reset and the Open Beta alert.')}</li>
        <li>{t('YouTube or Vimeo — when you paste a link to a video (our server asks for its title), and if a project embeds a video, only once you press play on it. We use YouTube’s no-cookie player; the video site then sees that you opened it.')}</li>
      </ul>
      <p>{t('We share data with authorities only when the law requires it, and we tell you when we’re allowed to.')}</p>

      <h2>{t('Moving data to another country')}</h2>
      <p>{t('Because Lefa runs on servers in the United States, what you give us — account details, what you upload, and your parts lists — is transferred there when you use the service, and kept as long as the rest of your data (see below). Cloudflare and Google handle some of it on the way, as listed above. If you don’t want your data handled in another country, please don’t use Lefa; you can delete your account at any time.')}</p>

      <h2>{t('Who sees what')}</h2>
      <p>{t('Your email is never shown to other people. Private projects and files are visible only to you; that limit is enforced on our servers, not just in the page. Our staff see your data only to handle reports, rights checks and support, and each such action is logged.')}</p>

      <h2>{t('How we protect it')}</h2>
      <ul>
        <li>{t('Passwords and session and connection tokens are stored only as one-way hashes.')}</li>
        <li>{t('The site is served over HTTPS.')}</li>
        <li>{t('Access to private projects and files is checked on the server for every request.')}</li>
        <li>{t('Sign-ins, sign-ups and comments are rate-limited, and staff actions are logged.')}</li>
        <li>{t('Only the people who run Lefa can reach the servers, with keys rather than passwords.')}</li>
      </ul>
      <p>{t('No service is perfectly safe. If something happens to your data that matters, we’ll tell you and say what we’re doing.')}</p>

      <h2>{t('Your copy, and leaving')}</h2>
      <p>{t('Settings › Account & privacy makes a .zip of your data — profile, projects with their versions and original files, posts, comments, parts lists and orders — that you can download for 7 days. You can also change your profile and what we email you there.')}</p>
      <p>{t('Deleting your account removes your login, profile, works, posts, photos, follows, saves and parts lists right away. Your comments on other people’s work lose their text and show “Deleted account”, so replies still make sense. Order and payment records are kept for 5 years, as e-commerce law requires, with your name, phone and address removed. You can’t delete your account while a paid order is still on its way.')}</p>
      <p>{t('Copies in our backups can remain until those backups are replaced. We keep only the most recent database backups, so they age out as new ones are made.')}</p>

      <h2>{t('How long we keep things')}</h2>
      <ul>
        <li>{t('Import files: 7 days after an import finishes, 30 days if you never finish it.')}</li>
        <li>{t('Your data download: 7 days.')}</li>
        <li>{t('Rate-limit counters: about a day.')}</li>
        <li>{t('Open Beta alert sign-ups: {n} days from when you agreed.', { n: CBT_CONFIG.retentionDays! })}</li>
        <li>{t('Visit, sign-up and share counts: not decided yet (see below).')}</li>
        <li>{t('Refused Litor Syncs: 30 days at most.')}</li>
        <li>{t('Your account data: until you delete your account, then removed right away (see above).')}</li>
        <li>{t('Backups: until they are replaced by newer ones.')}</li>
        <li>{t('Server logs: the request log is kept 14 days; error logs aren’t limited by time yet (see below).')}</li>
        <li>{t('Audit log, report and appeal records: not decided yet (see below).')}</li>
      </ul>

      <h2>{t('Your rights')}</h2>
      <p>{t('You can see, correct, download and delete your data, ask us to stop using it, and take back a consent you gave (for example AI suggestions), at any time. Most of it you can do yourself in Settings. For anything else, write to us from Settings › Help & support and we’ll answer. You can’t be treated worse for using these rights.')}</p>
      <p>{rich(t('If you think we handled your data wrongly and we haven’t put it right, you can also contact the Personal Information Infringement Report Center (privacy.kisa.or.kr, 118), the Personal Information Dispute Mediation Committee (kopico.go.kr, 1833-6972), the Supreme Prosecutors’ Office (spo.go.kr, 1301) or the National Police Agency (ecrm.police.go.kr, 182). Reports about copyright are separate: see <0>how to report a copyright problem</0>.'), [(c) => <Link className="lf-link" href="/copyright">{c}</Link>])}</p>

      <h2>{t('Children')}</h2>
      <p>{t('Lefa isn’t meant for young children. Korean law asks for a parent’s or guardian’s consent before we handle the data of someone under 14. The minimum age to sign up is still to be decided.')}</p>

      <h2>{t('Still to decide')}</h2>
      <p>{t('These depend on choices we haven’t made yet. We’ll publish them here before launch:')}</p>
      <ul>
        <li>{t('Who runs Lefa (the operator’s name and address), who is responsible for personal information, and where to write to them.')}</li>
        <li>{t('How long the audit log, report and appeal records and error logs are kept, and how long backups are kept after an account is deleted.')}</li>
        <li>{t('How long visit, sign-up and share counts are kept, and whether you can switch counting off (for example by honouring your browser’s Do Not Track or Global Privacy Control setting).')}</li>
        <li>{t('The minimum age to sign up, and what we need from a parent or guardian under that age.')}</li>
        <li>{t('Which service sends our email, and whether we move storage or backups out of the United States.')}</li>
        <li>{t('How quickly we answer requests to see, fix or delete data.')}</li>
      </ul>
    </DocPage>
  );
}
