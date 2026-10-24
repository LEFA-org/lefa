import { Link } from '@/components/Link';
import { Badge, ButtonLink, EmptyState, Panel, StatusBadge } from '@lefa/ui';
import { LoginPrompt } from '@/components/LoginPrompt';
import { BecomeCreator, LogoutAction, NotificationPrefs, ProfileExtrasForm, ProfileForm } from '@/components/SettingsForms';
import { Loading } from '@/components/Loading';
import { LitorConnections } from '@/components/litor/LitorConnections';
import { useApi, useSession, useTitle } from '@/lib/api';
import { fmtDate, OBJECT_TYPE_LABEL, REASON_LABEL } from '@/lib/labels';
import type { CaseItem, CreatorProfile } from '@/lib/types';

const ROLE_LABEL: Record<string, string> = { user: '회원', creator: '창작자', moderator: '검토자', admin: '관리자' };

export function Settings() {
  useTitle('설정');
  const { me, ready } = useSession();
  const reports = useApi<{ items: CaseItem[] }>(me ? '/reports/mine' : null);
  const prefs = useApi<Record<string, boolean>>(me ? '/me/notification-prefs' : null);
  const profile = useApi<CreatorProfile>(me ? `/creators/${me.profile.handle}` : null);
  if (!ready) return <Loading />;
  if (!me) return <><h1>설정</h1><LoginPrompt next="/settings" /></>;
  if (!reports || !prefs || !profile) return <Loading />;
  const isCreator = me.roles.includes('creator');
  return (
    <>
      <div className="page-head">
        <h1>설정</h1>
        <LogoutAction />
      </div>
      <div className="two-col">
        <div className="lefa-stack">
          <Panel>
            <h2>프로필</h2>
            <p className="lefa-muted">@{me.profile.handle} · {me.user.email}</p>
            <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)', marginBottom: 'var(--lefa-space-4)' }}>
              {me.roles.map((r) => <Badge key={r} tone={r === 'creator' ? 'success' : r === 'user' ? 'neutral' : 'info'}>{ROLE_LABEL[r] ?? r}</Badge>)}
            </div>
            <ProfileForm me={me} />
          </Panel>
          <Panel>
            <h2>프로필 링크 · 대표 작품</h2>
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
              <Link href={`/creators/${me.profile.handle}`}>내 프로필</Link>에 표시돼요.
            </p>
            <ProfileExtrasForm
              links={profile.ok ? profile.data.creator.links : []}
              pinnedCreationId={profile.ok ? profile.data.pinned?.id ?? null : null}
              works={profile.ok ? profile.data.creations.map((c) => ({ id: c.id, title: c.title })) : []}
            />
          </Panel>
          <Panel>
            <h2 id="notifications">알림</h2>
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>사이트 안 알림만 보내요. 푸시·이메일 알림은 기본으로 꺼져 있어요.</p>
            {prefs.ok ? <NotificationPrefs initial={prefs.data} /> : <p className="lefa-muted">{prefs.error.message}</p>}
          </Panel>
          <Panel>
            <h2>창작자</h2>
            {isCreator ? (
              <div className="lefa-row">
                <p className="lefa-muted" style={{ margin: 0 }}>창작자 기능을 사용 중이에요.</p>
                <ButtonLink as={Link} href="/studio" variant="secondary" size="sm">Studio 열기</ButtonLink>
              </div>
            ) : (
              <>
                <p className="lefa-muted">작품을 올리고 포트폴리오를 만들려면 창작자 기능을 켜 주세요.</p>
                <BecomeCreator />
              </>
            )}
          </Panel>
          {isCreator && (
            <Panel>
              <h2 id="litor">Litor 연결</h2>
              <LitorConnections />
            </Panel>
          )}
        </div>
        <Panel>
          <h2>내 신고 내역</h2>
          {!reports.ok ? (
            <EmptyState title="불러오지 못했어요">{reports.error.message}</EmptyState>
          ) : reports.data.items.length === 0 ? (
            <EmptyState title="접수한 신고가 없어요" action={<ButtonLink as={Link} href="/legal/report" variant="secondary" size="sm">신고하기</ButtonLink>} />
          ) : (
            <ul className="list">
              {reports.data.items.map((c) => (
                <li key={c.id} className="list-item">
                  <div>
                    <strong className="mono">{c.caseNumber}</strong>
                    <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                      {OBJECT_TYPE_LABEL[c.objectType]} · {REASON_LABEL[c.reason] ?? c.reason} · {fmtDate(c.createdAt)}
                    </div>
                  </div>
                  <StatusBadge status={c.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
