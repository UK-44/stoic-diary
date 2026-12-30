"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser, requireUserId } from "@/lib/auth";
import { sendToUser } from "./push";
import { isTime, nextOccurrence } from "./schedule";
import { MAX_MESSAGE_LENGTH, type NotificationInput } from "./types";

export type ActionResult = { ok: true } | { ok: false; error: string };

const MAX_NOTIFICATIONS = 20;

function validate(input: NotificationInput): string | null {
  if (input.message.trim() === "") return "文言を入力してください";
  if (input.message.trim().length > MAX_MESSAGE_LENGTH) {
    return `文言は ${MAX_MESSAGE_LENGTH} 文字以内で入力してください`;
  }
  if (!isTime(input.time)) return "時刻を指定してください";
  return null;
}

const toData = (input: NotificationInput) => ({
  message: input.message.trim(),
  time: input.time,
  enabled: input.enabled,
  nextSendAt: nextOccurrence(input.time, new Date()),
});

// ---------- 通知の内容 ----------

export async function createNotification(input: NotificationInput): Promise<ActionResult> {
  const user = await requireUser();
  const error = validate(input);
  if (error) return { ok: false, error };
  if ((await prisma.notification.count({ where: { userId: user.id } })) >= MAX_NOTIFICATIONS) {
    return { ok: false, error: `通知は ${MAX_NOTIFICATIONS} 件まで登録できます` };
  }

  await prisma.notification.create({ data: { userId: user.id, ...toData(input) } });
  revalidatePath("/settings/notifications");
  return { ok: true };
}

export async function updateNotification(
  id: string,
  input: NotificationInput,
): Promise<ActionResult> {
  const userId = await requireUserId();
  const error = validate(input);
  if (error) return { ok: false, error };

  const { count } = await prisma.notification.updateMany({
    where: { id, userId },
    data: toData(input),
  });
  if (count === 0) return { ok: false, error: "対象が見つかりません" };
  revalidatePath("/settings/notifications");
  return { ok: true };
}

export async function deleteNotification(id: string): Promise<ActionResult> {
  const userId = await requireUserId();
  const { count } = await prisma.notification.deleteMany({ where: { id, userId, kind: "MESSAGE" } });
  if (count === 0) return { ok: false, error: "対象が見つかりません" };
  revalidatePath("/settings/notifications");
  return { ok: true };
}

// ---------- 送り先（この端末） ----------

export type SubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

export async function saveSubscription(input: SubscriptionInput): Promise<ActionResult> {
  const user = await requireUser();
  const { endpoint, keys } = input;
  if (!endpoint?.startsWith("https://") || !keys?.p256dh || !keys?.auth) {
    return { ok: false, error: "通知の登録情報が不正です" };
  }

  const data = { userId: user.id, p256dh: keys.p256dh, auth: keys.auth };
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: data,
    create: { endpoint, ...data },
  });
  return { ok: true };
}

export async function deleteSubscription(endpoint: string): Promise<ActionResult> {
  const userId = await requireUserId();
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
  return { ok: true };
}

/** 登録済みの端末へ、確認用の通知をすぐに送る。 */
export async function sendTestNotification(): Promise<ActionResult> {
  const userId = await requireUserId();
  const sent = await sendToUser(userId, "テスト通知です。このように届きます。").catch((e) => {
    console.error("sendTestNotification failed", e);
    return 0;
  });
  return sent > 0 ? { ok: true } : { ok: false, error: "通知を送れませんでした" };
}
