-- CreateEnum
CREATE TYPE "exercise_report_reason" AS ENUM ('wrong_answer', 'unclear', 'wrong_language', 'inappropriate', 'other');

-- CreateTable
CREATE TABLE "exercise_reports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "reason" "exercise_report_reason" NOT NULL,
    "comment" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exercise_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exercise_reports_exercise_idx" ON "exercise_reports"("exercise_id");

-- CreateIndex
CREATE INDEX "exercise_reports_created_idx" ON "exercise_reports"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "exercise_reports_user_exercise_key" ON "exercise_reports"("user_id", "exercise_id");

-- AddForeignKey
ALTER TABLE "exercise_reports" ADD CONSTRAINT "exercise_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercise_reports" ADD CONSTRAINT "exercise_reports_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- docs/database/indexes-and-constraints.md → exercise_reports_comment_not_blank
ALTER TABLE "exercise_reports" ADD CONSTRAINT "exercise_reports_comment_not_blank"
  CHECK ("comment" IS NULL OR "comment" ~ '[^[:space:]]');
