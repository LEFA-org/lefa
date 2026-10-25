import { Link } from '@/components/Link';
import { ReportForm } from '@/components/ReportForm';
import { useSearchParams } from 'react-router-dom';
import { Loading } from '@/components/Loading';
import { useSession, useTitle } from '@/lib/api';
import { OBJECT_TYPE_LABEL } from '@/lib/labels';

export function Report() {
  useTitle('신고하기');
  const sp = Object.fromEntries(useSearchParams()[0]);
  const { me, ready } = useSession();
  if (!ready) return <Loading />;
  const type = sp.type && sp.type in OBJECT_TYPE_LABEL ? sp.type : undefined;
  const id = sp.id && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : undefined;
  return (
    <>
      <p><Link href="/legal">← 정책과 신고</Link></p>
      <h1>권리 침해·콘텐츠 신고</h1>
      <p className="lefa-muted">회원이 아니어도 신고할 수 있어요. 접수 후 받은 조회 코드로 처리 상황을 확인할 수 있습니다.</p>
      <ReportForm loggedIn={!!me} objectType={type} objectId={id} />
    </>
  );
}
