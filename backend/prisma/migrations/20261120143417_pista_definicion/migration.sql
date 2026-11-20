-- PRD-03 (ADR-0008, docs/database): definición de la palabra como pista, pista elegida por ítem
-- y si se pidió ver la traducción. Solo columnas nuevas, nulables o con valor por defecto.

-- CreateEnum
CREATE TYPE "hint_kind" AS ENUM ('translation', 'definition');

-- AlterTable
ALTER TABLE "practice_session_items" ADD COLUMN     "hint_kind" "hint_kind";

-- AlterTable
ALTER TABLE "review_attempts" ADD COLUMN     "hint_revealed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "vocabulary_items" ADD COLUMN     "definition" VARCHAR(300),
ADD COLUMN     "definition_requested_at" TIMESTAMPTZ(3);
