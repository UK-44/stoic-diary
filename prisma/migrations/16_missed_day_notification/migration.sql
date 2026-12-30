-- 前日の日記が未記入のとき、習慣の日数が 1 日目に戻る前に知らせる通知。
-- 既存の通知（好きな文言を毎日送る）は MESSAGE のまま変わらない。
CREATE TYPE "NotificationKind" AS ENUM ('MESSAGE', 'MISSED_DAY');
ALTER TABLE "Notification" ADD COLUMN "kind" "NotificationKind" NOT NULL DEFAULT 'MESSAGE';

-- 全ユーザーに 1 件ずつ用意する（21:00 JST = 12:00 UTC。時刻とオン・オフは設定画面で変えられる）。
INSERT INTO "Notification" ("id", "userId", "kind", "message", "time", "nextSendAt", "updatedAt")
SELECT gen_random_uuid()::text, u."id", 'MISSED_DAY', '前の日が未記入のとき、習慣の日数が戻る前に知らせる', '21:00',
  date_trunc('day', now() AT TIME ZONE 'utc') + interval '12 hours'
    + CASE WHEN (now() AT TIME ZONE 'utc')::time >= '12:00' THEN interval '1 day' ELSE interval '0' END,
  now() AT TIME ZONE 'utc'
FROM "User" u;
