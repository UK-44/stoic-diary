import type { NotificationKind } from "@/lib/generated/prisma/enums";

export const MAX_MESSAGE_LENGTH = 200;

/** 設定画面で編集する通知 1 件の内容。 */
export type NotificationInput = {
  message: string;
  time: string; // "HH:MM"（JST）
  enabled: boolean;
};
export type NotificationRow = NotificationInput & { id: string; kind: NotificationKind };
