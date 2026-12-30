// 대기자에게 보내는 메일 (계약 §3.2): 일회용 링크 토큰과 본문. 토큰 원문은 메일에만 있고 DB에는 sha256만 남긴다.
// 본문은 여기 둔다 — 워커 컨테이너에는 apps/web이 들어가지 않는다 (apps/worker/container/Dockerfile)
import { createHash, randomBytes } from 'node:crypto';
import { waitlistTokens, type WAITLIST_TOKEN_PURPOSES } from '@lefa/db';
import { CBT_CONFIG } from './cbt-config';
import { db } from './db';
import type { Locale } from './locale';

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const serviceUrl = () => (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
type Purpose = (typeof WAITLIST_TOKEN_PURPOSES)[number];

/** 새 일회용 토큰 (원문을 돌려준다) */
export async function issueToken(signupId: string, purpose: Purpose, payload: Record<string, unknown> = {}): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.insert(waitlistTokens).values({ id: sha256(token), signupId, purpose, payload, expiresAt: new Date(Date.now() + CBT_CONFIG.confirmTokenHours * 3_600_000) });
  return token;
}
export const manageLink = (token: string) => `${serviceUrl()}/waitlist/cancel?token=${token}`;
export const confirmLink = (token: string) => `${serviceUrl()}/waitlist/confirm?token=${token}`;

type Text = { subject: string; body: string };
type Kind = 'manage' | 'resubscribe' | 'open';
export const MAIL_TEXT: Record<Locale, Record<Kind, Text>> = {
  en: {
    manage: { subject: 'Manage your Open Beta alert', body: 'You can cancel your sign-up from the link below.\n{link}\n\nThe link works once, for {hours} hours. If you didn’t ask for it, you can ignore this email.' },
    resubscribe: { subject: 'Turn your Open Beta alert back on?', body: 'Someone signed up again with an address that had cancelled. Confirm from the link below and we’ll let you know when the Open Beta opens.\n{link}\n\nThe link works once, for {hours} hours. If it wasn’t you, you don’t need to do anything.' },
    open: { subject: 'The Lefa Open Beta is open', body: 'The Lefa Open Beta is open. Start here.\n{service}\n\nWe’re sending this once because you asked to be told. To cancel your sign-up, use the link below. It works once, for {hours} hours.\n{link}' },
  },
  ko: {
    manage: { subject: '[Lefa] 오픈 베타 알림 신청 관리', body: '아래 링크에서 신청을 철회할 수 있어요.\n{link}\n\n링크는 {hours}시간 동안 한 번만 쓸 수 있어요. 직접 요청하지 않았다면 이 메일은 지우셔도 돼요.' },
    resubscribe: { subject: '[Lefa] 오픈 베타 알림을 다시 신청할까요?', body: '신청을 철회했던 주소로 다시 신청이 들어왔어요. 아래 링크에서 확인하면 오픈 베타가 열릴 때 알려드려요.\n{link}\n\n링크는 {hours}시간 동안 한 번만 쓸 수 있어요. 직접 신청하지 않았다면 아무것도 하지 않아도 돼요.' },
    open: { subject: '[Lefa] 오픈 베타가 열렸어요', body: 'Lefa 오픈 베타가 열렸어요. 아래 주소에서 시작해 보세요.\n{service}\n\n알림을 신청해 주셔서 이 메일을 한 번 보내드려요. 신청을 철회하려면 아래 링크를 눌러 주세요. 링크는 {hours}시간 동안 한 번만 쓸 수 있어요.\n{link}' },
  },
  ja: {
    manage: { subject: '[Lefa] オープンベータ通知の登録管理', body: '下のリンクから登録を取り消せます。\n{link}\n\nリンクは{hours}時間のあいだ一度だけ使えます。お心当たりがない場合は、このメールを削除してください。' },
    resubscribe: { subject: '[Lefa] オープンベータ通知にもう一度登録しますか？', body: '登録を取り消したアドレスで、もう一度お申し込みがありました。下のリンクで確認すると、オープンベータの開始をお知らせします。\n{link}\n\nリンクは{hours}時間のあいだ一度だけ使えます。お心当たりがない場合は、何もする必要はありません。' },
    open: { subject: '[Lefa] オープンベータを開始しました', body: 'Lefaのオープンベータを開始しました。下のアドレスから始められます。\n{service}\n\n通知をお申し込みいただいたので、このメールを一度だけお送りします。登録を取り消すには下のリンクを開いてください。リンクは{hours}時間のあいだ一度だけ使えます。\n{link}' },
  },
};

const fill = (s: string, link: string) => s.replaceAll('{link}', link).replaceAll('{service}', serviceUrl()).replaceAll('{hours}', String(CBT_CONFIG.confirmTokenHours));
export function waitlistMail(kind: Kind, locale: Locale, link: string): Text {
  const t = MAIL_TEXT[locale][kind];
  return { subject: t.subject, body: fill(t.body, link) };
}
