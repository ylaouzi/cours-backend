-- AlterTable
ALTER TABLE "public"."Choice" ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "public"."Question" ADD COLUMN     "position" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Choice_questionId_position_idx" ON "public"."Choice"("questionId", "position");

-- CreateIndex
CREATE INDEX "Question_quizId_position_idx" ON "public"."Question"("quizId", "position");


-- Backfill: existing rows all default to 0, which would leave their order
-- undefined. ctid reflects physical insertion order, which is the authored
-- order for rows that have not been updated since being seeded.
UPDATE "public"."Question" q
SET "position" = ranked.rn
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "quizId" ORDER BY ctid) AS rn
  FROM "public"."Question"
) AS ranked
WHERE q.id = ranked.id;

UPDATE "public"."Choice" c
SET "position" = ranked.rn
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "questionId" ORDER BY ctid) AS rn
  FROM "public"."Choice"
) AS ranked
WHERE c.id = ranked.id;
