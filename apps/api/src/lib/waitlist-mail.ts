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

// ── CBT 참여 신청 메일 (0081): 접수(상태 링크) · 상태 링크 다시 보내기 · 승인(가입 안내) · 거절
export const applicationStatusLink = (token: string) => `${serviceUrl()}/apply/status?token=${token}`;
export type ApplicationMailKind = 'receipt' | 'status' | 'approved' | 'declined';
const APPLICATION_TEXT: Record<Locale, Record<ApplicationMailKind, Text>> = {
  en: {
    receipt: { subject: 'We got your Lefa closed beta application', body: 'Thanks for applying. We’ll email you once we’ve looked at it. It can take a few days.\n\nCheck your application, or withdraw it any time:\n{link}\n\nThe link works for {days} days. If you didn’t apply, you can withdraw from the link or ignore this email.' },
    status: { subject: 'Your Lefa closed beta application', body: 'Here’s the link to check your application or withdraw it.\n{link}\n\nThe link works for {days} days. If you didn’t ask for it, you can ignore this email.' },
    approved: { subject: 'You’re in: the Lefa closed beta', body: 'Thanks for applying. You can join the Lefa closed beta now.\n\n1. Sign up with this email address (the one that got this message).\n2. Confirm your email when we ask.\n\nStart here:\n{link}\n\nIf you didn’t apply, you can ignore this email.' },
    declined: { subject: 'About your Lefa closed beta application', body: 'Thanks for applying. We can’t take your application this time.\n\nWe keep your email and note for {retention} days at most. To delete them sooner, withdraw from the link below.\n{link}' },
  },
  ko: {
    receipt: { subject: '[Lefa] 클로즈 베타 신청을 받았어요', body: '신청해 주셔서 고마워요. 살펴본 뒤 메일로 알려드릴게요. 며칠 걸릴 수 있어요.\n\n아래 링크에서 신청 상태를 확인하거나 언제든 철회할 수 있어요.\n{link}\n\n링크는 {days}일 동안 열려요. 직접 신청하지 않았다면 링크에서 철회하거나 이 메일을 지우셔도 돼요.' },
    status: { subject: '[Lefa] 클로즈 베타 신청 상태 링크', body: '신청 상태를 확인하거나 철회할 수 있는 링크예요.\n{link}\n\n링크는 {days}일 동안 열려요. 직접 요청하지 않았다면 이 메일은 지우셔도 돼요.' },
    approved: { subject: '[Lefa] 클로즈 베타 참여가 승인됐어요', body: '신청해 주셔서 고마워요. 이제 Lefa 클로즈 베타에 참여할 수 있어요.\n\n1. 이 메일을 받은 주소로 가입해 주세요.\n2. 안내에 따라 메일 주소를 확인해 주세요.\n\n여기서 시작해요:\n{link}\n\n직접 신청하지 않았다면 이 메일은 지우셔도 돼요.' },
    declined: { subject: '[Lefa] 클로즈 베타 신청 결과를 알려드려요', body: '신청해 주셔서 고마워요. 이번에는 신청을 받지 못했어요.\n\n메일 주소와 남기신 글은 최대 {retention}일 동안만 보관해요. 더 일찍 지우려면 아래 링크에서 철회해 주세요.\n{link}' },
  },
  ja: {
    receipt: { subject: '[Lefa] クローズドベータのお申し込みを受け付けました', body: 'お申し込みありがとうございます。確認のうえ、メールでお知らせします。数日かかることがあります。\n\n下のリンクで申し込みの状況を確認したり、いつでも取り下げたりできます。\n{link}\n\nリンクは{days}日間使えます。お心当たりがない場合は、リンクから取り下げるか、このメールを削除してください。' },
    status: { subject: '[Lefa] クローズドベータ申し込みの状況リンク', body: '申し込みの状況の確認と取り下げができるリンクです。\n{link}\n\nリンクは{days}日間使えます。お心当たりがない場合は、このメールを削除してください。' },
    approved: { subject: '[Lefa] クローズドベータへの参加が承認されました', body: 'お申し込みありがとうございます。Lefaのクローズドベータに参加できるようになりました。\n\n1. このメールを受け取ったアドレスで登録してください。\n2. 案内に従ってメールアドレスを確認してください。\n\nこちらから始められます:\n{link}\n\nお心当たりがない場合は、このメールを削除してください。' },
    declined: { subject: '[Lefa] クローズドベータのお申し込みについて', body: 'お申し込みありがとうございます。今回はお受けできませんでした。\n\nメールアドレスとご記入いただいた内容は、最長{retention}日間だけ保管します。早く削除したい場合は、下のリンクから取り下げてください。\n{link}' },
  },
};
/** kind별 본문. link: receipt · status · declined는 상태 링크, approved는 가입 화면(beta, BETA_URL이 없으면 service 주소) */
export function applicationMail(kind: ApplicationMailKind, locale: Locale, token?: string): Text {
  const base = (process.env.BETA_URL || serviceUrl()).replace(/\/$/, '');
  const link = kind === 'approved' ? `${base}/signup` : applicationStatusLink(token ?? '');
  const t = APPLICATION_TEXT[locale][kind];
  return { subject: t.subject, body: t.body.replaceAll('{link}', link).replaceAll('{days}', String(CBT_CONFIG.applyLinkDays)).replaceAll('{retention}', String(CBT_CONFIG.applyRetentionDays ?? '')) };
}
