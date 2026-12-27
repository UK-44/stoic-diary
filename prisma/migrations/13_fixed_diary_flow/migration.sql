-- 日記の流れを固定する: 目指す姿 → 長期目標 → 総合評価 → 座右の銘 → 心技体 → メモ（→ 自由に追加した項目）
-- 固定の項目は DiaryComponent.key（motto / shingitai / memo）で見分ける。日記の入力データは変更しない。

-- 目指す姿を長期目標から独立させる。これまで longTermGoal に入っていたのは「目指す姿」なので移し替える。
ALTER TABLE "User" ADD COLUMN "aspiration" TEXT;
UPDATE "User" SET "aspiration" = "longTermGoal", "longTermGoal" = NULL, "longTermGoalDate" = NULL;

-- 座右の銘: 同名の固定メッセージがあれば、それを固定項目にする。
UPDATE "DiaryComponent" SET "key" = 'motto'
WHERE "id" IN (
  SELECT DISTINCT ON ("userId") "id" FROM "DiaryComponent"
  WHERE "type" = 'FIXED_MESSAGE' AND "name" = '座右の銘'
  ORDER BY "userId", "order"
);

-- 心技体: 「心：…」「技：…」「体：…」の 3 項目だけの箇条書きで書かれた固定メッセージがあれば、
-- 文面を 3 つの詳細に分けて固定項目にする（元の文面も config.message に残る）。
UPDATE "DiaryComponent" c SET
  "key" = 'shingitai',
  "name" = '心技体',
  "type" = 'SHINGITAI',
  "config" = c."config" || jsonb_build_object('details', jsonb_build_object(
    'mind',  regexp_replace(s.parts[1], '(^|>)心[：:]\s*', '\1'),
    'skill', regexp_replace(s.parts[2], '(^|>)技[：:]\s*', '\1'),
    'body',  regexp_replace(s.parts[3], '(^|>)体[：:]\s*', '\1')
  ))
FROM (
  SELECT DISTINCT ON ("userId") "id",
    regexp_match("config"->>'message', '^<ul><li>(.*)</li><li>(.*)</li><li>(.*)</li></ul>$') AS parts
  FROM "DiaryComponent"
  WHERE "type" = 'FIXED_MESSAGE'
    AND "name" LIKE '%心技体%'
    AND (length("config"->>'message') - length(replace("config"->>'message', '<li>', ''))) = 3 * length('<li>')
    AND "config"->>'message' ~ '^<ul><li>.*心[：:].*</li><li>.*技[：:].*</li><li>.*体[：:].*</li></ul>$'
  ORDER BY "userId", "order"
) s
WHERE c."id" = s."id";

-- まだ無い固定項目を補う（メモは初期項目の key をそのまま使う）。
INSERT INTO "DiaryComponent" ("id", "userId", "key", "name", "type", "config", "order", "updatedAt")
SELECT gen_random_uuid()::text, u."id", f."key", f."name", f."type"::"ComponentType", '{}'::jsonb, f."order", CURRENT_TIMESTAMP
FROM "User" u
CROSS JOIN (VALUES
  ('motto', '座右の銘', 'FIXED_MESSAGE', 1),
  ('shingitai', '心技体', 'SHINGITAI', 2),
  ('memo', 'メモ', 'RICH_TEXT', 3)
) AS f("key", "name", "type", "order")
WHERE EXISTS (SELECT 1 FROM "DiaryComponent" c WHERE c."userId" = u."id")
ON CONFLICT ("userId", "key") DO NOTHING;
