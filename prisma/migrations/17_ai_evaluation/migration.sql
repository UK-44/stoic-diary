-- AI によるその日の評価と、利用料金の記録。以前の自己評価（DiaryEntry.rating）はそのまま残す。
CREATE TABLE "DayEvaluation" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "score" INTEGER,
  "headline" TEXT NOT NULL,
  "review" TEXT NOT NULL,
  "nextAction" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "evaluatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DayEvaluation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DayEvaluation_entryId_key" ON "DayEvaluation"("entryId");
ALTER TABLE "DayEvaluation" ADD CONSTRAINT "DayEvaluation_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "DiaryEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AiUsage" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "inputTokens" INTEGER NOT NULL DEFAULT 0,
  "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "costMicroUsd" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiUsage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiUsage_createdAt_idx" ON "AiUsage"("createdAt");
ALTER TABLE "AiUsage" ADD CONSTRAINT "AiUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase の公開 API（anon キー）から読み書きされないようにする。
ALTER TABLE "DayEvaluation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AiUsage" ENABLE ROW LEVEL SECURITY;
