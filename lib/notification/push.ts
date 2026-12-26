import { sendNotification } from "web-push";
import { prisma } from "@/lib/db";

// プッシュ配信元（Apple / Google）に伝える連絡先。URL か mailto: が必須。
const VAPID_SUBJECT = "https://stoic-diary.vercel.app";

/** 通知の鍵（VAPID）。環境変数が未設定なら null。 */
function vapidKeys() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/** ブラウザが通知を購読するときに使う公開鍵（未設定なら null）。 */
export function getVapidPublicKey(): string | null {
  return vapidKeys()?.publicKey ?? null;
}

/**
 * ユーザーの全端末へ通知を送り、送れた端末数を返す。
 * アプリの削除や通知オフで無効になった送り先は、ここで片付ける。
 */
export async function sendToUser(userId: string, message: string): Promise<number> {
  const keys = vapidKeys();
  if (!keys) throw new Error("環境変数 VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY が設定されていません");

  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
  const results = await Promise.all(
    subscriptions.map(async (s) => {
      try {
        await sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ body: message }),
          {
            vapidDetails: { subject: VAPID_SUBJECT, ...keys },
            TTL: 30 * 60, // 圏外などで 30 分以上届けられなければ諦める（時刻のずれた通知を出さない）
            urgency: "high",
            timeout: 10_000,
          },
        );
        return true;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.deleteMany({ where: { id: s.id } });
        } else {
          console.error("通知の送信に失敗しました", status ?? e);
        }
        return false;
      }
    }),
  );
  return results.filter(Boolean).length;
}
