import type { Metadata } from 'next';
import { DocPage } from '@/components/DocPage';

export const metadata: Metadata = { title: 'Privacy' };
export default function Privacy() {
  return (
    <DocPage title="Privacy" note="Draft — a summary of how Lefa handles your data. The full policy will be published after legal review.">
      <h2>What we keep</h2>
      <ul>
        <li>Your email and a hashed password (we never store the password itself), to sign you in.</li>
        <li>Your name, handle and bio — shown on your public profile.</li>
        <li>Sign-in sessions, to keep your account secure. Session tokens are stored only as hashes.</li>
        <li>What you upload — photos, models and comments — to run the service.</li>
        <li>The parts you add to My parts and your Wanted Lists, visible only to you.</li>
      </ul>
      <h2>Who sees what</h2>
      <p>Your email is never shown to other people. Private projects and files are visible only to you; that limit is enforced on our servers, not just in the page.</p>
      <h2>Still to decide</h2>
      <p>How long data is kept after you close your account, and where it’s stored, depend on choices we haven’t made yet. We’ll publish them here before launch.</p>
    </DocPage>
  );
}
