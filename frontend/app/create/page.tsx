import { Panel } from '@lefa/ui';
import { CreateWizard } from '@/components/CreateWizard';
import { LoginPrompt } from '@/components/LoginPrompt';
import { BecomeCreator } from '@/components/SettingsForms';
import { getMe } from '@/lib/api';

export const metadata = { title: '작품 올리기' };

export default async function Create() {
  const me = await getMe();
  return (
    <>
      <h1>작품 올리기</h1>
      {!me ? (
        <LoginPrompt next="/create" message="작품을 올리려면 로그인해 주세요." />
      ) : !me.roles.includes('creator') ? (
        <Panel>
          <h2>창작자 기능을 켜 주세요</h2>
          <p className="lefa-muted">창작자가 되면 작품 초안을 만들고, 사진과 권리 정보를 관리하고, 공개할 수 있어요.</p>
          <BecomeCreator />
        </Panel>
      ) : (
        <CreateWizard />
      )}
    </>
  );
}
