-- 固定の項目「やらないこと」を、項目を持つ全ユーザーに補う（座右の銘と心技体の間に表示する。位置は lib/diary/fixed.ts で決まる）。
-- 追加した enum の値は同じトランザクションでは使えないため、14 とは分けている。
INSERT INTO "DiaryComponent" ("id", "userId", "key", "name", "type", "config", "order", "updatedAt")
SELECT gen_random_uuid()::text, u."id", 'abstain', 'やらないこと', 'ABSTAIN', '{}'::jsonb, 1, CURRENT_TIMESTAMP
FROM "User" u
WHERE EXISTS (SELECT 1 FROM "DiaryComponent" c WHERE c."userId" = u."id")
ON CONFLICT ("userId", "key") DO NOTHING;
