import { Link } from '@/components/Link';
import { Button, ButtonLink, Card, Grid } from '@lefa/ui';
import { useSession, useTitle } from '@/lib/api';

const FEATURES = [
  ['제작·편집', '브릭 모델을 데스크톱에서 정밀하게 설계하고 편집합니다.'],
  ['LEFA로 보내기', '모델·부품표·렌더·단계 데이터를 LEFA로 보내면 비공개 초안이 만들어져요. 공개는 LEFA에서 검토를 거쳐 직접 결정해요.'],
  ['3D 단계 조립', '단계 데이터가 모델과 정확히 맞으면, 조립하는 사람이 설명서 대신 3D로 한 단계씩 따라 만들 수 있어요.'],
];

const LATER = ['언어·통화·지역별 구매 계획', '유사 작품·완성률 기반 추천', '협업 제작·함께 조립하기·교육'];

export function Litor() {
  useTitle('Litor');
  const { me } = useSession();
  const creator = me?.roles.includes('creator');
  return (
    <>
      <section className="hero" aria-labelledby="litor-title">
        <h1 id="litor-title">Litor — 창작자를 위한 데스크톱 제작 도구</h1>
        <p className="lefa-muted">
          Litor는 LEFA와 별도로 동작하는 전문 제작 프로그램입니다. 모델링·편집은 Litor에서, 공개·커뮤니티·조립 경험은 LEFA에서 담당해요.
          연결은 LEFA 설정에서 직접 켜야 하고, 언제든 끊을 수 있어요.
        </p>
        <div className="lefa-row">
          <Button disabled aria-describedby="dl-note">다운로드 (준비 중)</Button>
          {creator
            ? <ButtonLink as={Link} href="/settings#litor" variant="secondary">Litor 연결 관리</ButtonLink>
            : <ButtonLink as={Link} href="/create" variant="secondary">웹에서 작품 올리기</ButtonLink>}
        </div>
        <span id="dl-note" className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>공개 배포 일정은 추후 안내합니다. 연동 규격(v1.0)은 LEFA 쪽에 준비돼 있어요.</span>
      </section>
      <Grid>
        {FEATURES.map(([t, d]) => <Card key={t} title={t}><p className="lefa-muted" style={{ margin: 0 }}>{d}</p></Card>)}
      </Grid>
      <section style={{ marginTop: 'var(--lefa-space-6)' }}>
        <h2 style={{ fontSize: 'var(--lefa-text-md)' }}>나중에 검토할 기능</h2>
        <ul className="lefa-muted">{LATER.map((l) => <li key={l}>{l}</li>)}</ul>
      </section>
    </>
  );
}
