-- CreateEnum
CREATE TYPE "oauth_provider" AS ENUM ('google');

-- CreateEnum
CREATE TYPE "auth_client_type" AS ENUM ('web', 'mobile');

-- CreateEnum
CREATE TYPE "cefr_level" AS ENUM ('A1', 'A2', 'B1', 'B2', 'C1', 'C2');

-- CreateEnum
CREATE TYPE "lookup_direction" AS ENUM ('to_native', 'to_learning');

-- CreateEnum
CREATE TYPE "content_origin" AS ENUM ('provider', 'demo', 'fallback', 'manual');

-- CreateEnum
CREATE TYPE "part_of_speech" AS ENUM ('noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'conjunction', 'interjection', 'determiner', 'phrase', 'idiom', 'other');

-- CreateEnum
CREATE TYPE "language_register" AS ENUM ('neutral', 'formal', 'informal', 'colloquial', 'slang', 'technical');

-- CreateEnum
CREATE TYPE "situation_type" AS ENUM ('daily_life', 'work', 'study', 'travel', 'shopping', 'social', 'health', 'media');

-- CreateEnum
CREATE TYPE "exercise_type" AS ENUM ('multiple_choice', 'cloze', 'meaning_in_context', 'recall');

-- CreateEnum
CREATE TYPE "evaluation_method" AS ENUM ('option_match', 'normalized_match', 'self_assessed', 'ai_rubric');

-- CreateEnum
CREATE TYPE "review_status" AS ENUM ('new', 'learning', 'reviewing', 'mastered');

-- CreateEnum
CREATE TYPE "review_grade" AS ENUM ('again', 'hard', 'good', 'easy');

-- CreateEnum
CREATE TYPE "practice_session_status" AS ENUM ('in_progress', 'completed', 'abandoned');

-- CreateEnum
CREATE TYPE "provider_operation" AS ENUM ('translate', 'generate_scenarios', 'generate_exercises', 'evaluate_response');

-- CreateEnum
CREATE TYPE "provider_call_status" AS ENUM ('success', 'demo', 'provider_error', 'timeout', 'invalid_output', 'rate_limited');

-- CreateTable
CREATE TABLE "languages" (
    "code" VARCHAR(8) NOT NULL,
    "name_es" VARCHAR(60) NOT NULL,
    "native_name" VARCHAR(60) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "languages_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(320),
    "display_name" VARCHAR(120) NOT NULL,
    "avatar_url" VARCHAR(2048),
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "ui_locale" VARCHAR(8) NOT NULL DEFAULT 'es',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "demo_expires_at" TIMESTAMPTZ(3),
    "onboarding_completed_at" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "oauth_provider" NOT NULL,
    "provider_account_id" VARCHAR(255) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "client_type" "auth_client_type" NOT NULL,
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "user_id" UUID NOT NULL,
    "native_language_code" VARCHAR(8) NOT NULL DEFAULT 'es',
    "learning_language_code" VARCHAR(8) NOT NULL DEFAULT 'en',
    "proficiency_level" "cefr_level",
    "session_size" SMALLINT NOT NULL DEFAULT 10,
    "streaks_enabled" BOOLEAN NOT NULL DEFAULT true,
    "notifications_enabled" BOOLEAN NOT NULL DEFAULT false,
    "reminder_local_time" TIME(0),
    "quiet_hours_start" TIME(0),
    "quiet_hours_end" TIME(0),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "translation_cache" (
    "id" UUID NOT NULL,
    "source_language_code" VARCHAR(8) NOT NULL,
    "target_language_code" VARCHAR(8) NOT NULL,
    "examples_language_code" VARCHAR(8) NOT NULL,
    "query_normalized" VARCHAR(80) NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120),
    "schema_version" VARCHAR(24) NOT NULL,
    "result" JSONB NOT NULL,
    "hit_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_hit_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "translation_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vocabulary_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "learning_language_code" VARCHAR(8) NOT NULL,
    "native_language_code" VARCHAR(8) NOT NULL,
    "term" VARCHAR(200) NOT NULL,
    "term_normalized" VARCHAR(200) NOT NULL,
    "meaning" VARCHAR(300) NOT NULL,
    "part_of_speech" "part_of_speech",
    "register" "language_register",
    "senses" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "lookup_direction" "lookup_direction" NOT NULL,
    "origin" "content_origin" NOT NULL,
    "provider" VARCHAR(40),
    "model" VARCHAR(120),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vocabulary_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vocabulary_examples" (
    "id" UUID NOT NULL,
    "vocabulary_item_id" UUID NOT NULL,
    "sentence" VARCHAR(400) NOT NULL,
    "translation" VARCHAR(400),
    "position" SMALLINT NOT NULL,
    "origin" "content_origin" NOT NULL,
    "provider" VARCHAR(40),
    "model" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vocabulary_examples_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scenarios" (
    "id" UUID NOT NULL,
    "vocabulary_item_id" UUID NOT NULL,
    "situation_type" "situation_type" NOT NULL,
    "level" "cefr_level",
    "title" VARCHAR(120) NOT NULL,
    "content" JSONB NOT NULL,
    "schema_version" VARCHAR(24) NOT NULL,
    "prompt_version" VARCHAR(40),
    "origin" "content_origin" NOT NULL,
    "provider" VARCHAR(40),
    "model" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exercises" (
    "id" UUID NOT NULL,
    "vocabulary_item_id" UUID NOT NULL,
    "scenario_id" UUID,
    "type" "exercise_type" NOT NULL,
    "prompt" JSONB NOT NULL,
    "solution" JSONB NOT NULL,
    "explanation" VARCHAR(500) NOT NULL,
    "difficulty" SMALLINT,
    "schema_version" VARCHAR(24) NOT NULL,
    "prompt_version" VARCHAR(40),
    "origin" "content_origin" NOT NULL,
    "provider" VARCHAR(40),
    "model" VARCHAR(120),
    "times_served" INTEGER NOT NULL DEFAULT 0,
    "retired_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_states" (
    "vocabulary_item_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "review_status" NOT NULL DEFAULT 'new',
    "step" SMALLINT NOT NULL DEFAULT 0,
    "next_review_at" TIMESTAMPTZ(3) NOT NULL,
    "last_reviewed_at" TIMESTAMPTZ(3),
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "correct_count" INTEGER NOT NULL DEFAULT 0,
    "lapse_count" INTEGER NOT NULL DEFAULT 0,
    "last_grade" "review_grade",
    "scheduler_version" VARCHAR(24) NOT NULL DEFAULT 'ladder-v1',
    "is_suspended" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "review_states_pkey" PRIMARY KEY ("vocabulary_item_id")
);

-- CreateTable
CREATE TABLE "practice_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "practice_session_status" NOT NULL DEFAULT 'in_progress',
    "planned_count" SMALLINT NOT NULL,
    "answered_count" SMALLINT NOT NULL DEFAULT 0,
    "correct_count" SMALLINT NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_activity_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "practice_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practice_session_items" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "vocabulary_item_id" UUID NOT NULL,
    "exercise_id" UUID NOT NULL,
    "affects_schedule" BOOLEAN NOT NULL DEFAULT true,
    "answered_at" TIMESTAMPTZ(3),

    CONSTRAINT "practice_session_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_attempts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vocabulary_item_id" UUID NOT NULL,
    "session_item_id" UUID,
    "exercise_id" UUID,
    "exercise_type" "exercise_type" NOT NULL,
    "user_answer" VARCHAR(500),
    "is_correct" BOOLEAN NOT NULL,
    "evaluation_method" "evaluation_method" NOT NULL,
    "grade" "review_grade" NOT NULL,
    "response_ms" INTEGER,
    "affects_schedule" BOOLEAN NOT NULL,
    "scheduler_version" VARCHAR(24) NOT NULL,
    "step_before" SMALLINT NOT NULL,
    "step_after" SMALLINT,
    "next_review_at_after" TIMESTAMPTZ(3),
    "idempotency_key" UUID NOT NULL,
    "answered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grade_adjusted_at" TIMESTAMPTZ(3),

    CONSTRAINT "review_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_usage_logs" (
    "id" UUID NOT NULL,
    "request_id" VARCHAR(64) NOT NULL,
    "user_id" UUID,
    "operation" "provider_operation" NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "model" VARCHAR(120),
    "prompt_version" VARCHAR(40),
    "status" "provider_call_status" NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 1,
    "latency_ms" INTEGER NOT NULL,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "estimated_cost_usd" DECIMAL(12,6),
    "error_code" VARCHAR(60),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_accounts_provider_account_key" ON "oauth_accounts"("provider", "provider_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_accounts_user_provider_key" ON "oauth_accounts"("user_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_user_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_expires_idx" ON "auth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "translation_cache_expires_idx" ON "translation_cache"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "translation_cache_lookup_key" ON "translation_cache"("source_language_code", "target_language_code", "examples_language_code", "query_normalized", "provider", "schema_version");

-- CreateIndex
CREATE INDEX "vocabulary_items_user_created_idx" ON "vocabulary_items"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "vocabulary_items_user_pair_idx" ON "vocabulary_items"("user_id", "learning_language_code", "native_language_code");

-- CreateIndex
CREATE UNIQUE INDEX "vocabulary_items_user_term_key" ON "vocabulary_items"("user_id", "learning_language_code", "native_language_code", "term_normalized");

-- CreateIndex
CREATE UNIQUE INDEX "vocabulary_items_id_user_key" ON "vocabulary_items"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "vocabulary_examples_item_position_key" ON "vocabulary_examples"("vocabulary_item_id", "position");

-- CreateIndex
CREATE INDEX "scenarios_item_idx" ON "scenarios"("vocabulary_item_id");

-- CreateIndex
CREATE INDEX "review_states_user_status_idx" ON "review_states"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "review_states_item_user_key" ON "review_states"("vocabulary_item_id", "user_id");

-- CreateIndex
CREATE INDEX "practice_sessions_user_started_idx" ON "practice_sessions"("user_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "practice_session_items_item_idx" ON "practice_session_items"("vocabulary_item_id");

-- CreateIndex
CREATE INDEX "practice_session_items_exercise_idx" ON "practice_session_items"("exercise_id");

-- CreateIndex
CREATE UNIQUE INDEX "practice_session_items_session_position_key" ON "practice_session_items"("session_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "practice_session_items_session_item_key" ON "practice_session_items"("session_id", "vocabulary_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_attempts_session_item_key" ON "review_attempts"("session_item_id");

-- CreateIndex
CREATE INDEX "review_attempts_item_answered_idx" ON "review_attempts"("vocabulary_item_id", "answered_at" DESC);

-- CreateIndex
CREATE INDEX "review_attempts_user_answered_idx" ON "review_attempts"("user_id", "answered_at");

-- CreateIndex
CREATE INDEX "review_attempts_exercise_idx" ON "review_attempts"("exercise_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_attempts_idempotency_key" ON "review_attempts"("user_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "provider_usage_logs_created_idx" ON "provider_usage_logs"("created_at");

-- CreateIndex
CREATE INDEX "provider_usage_logs_user_created_idx" ON "provider_usage_logs"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_native_language_code_fkey" FOREIGN KEY ("native_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_learning_language_code_fkey" FOREIGN KEY ("learning_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_cache" ADD CONSTRAINT "translation_cache_source_language_code_fkey" FOREIGN KEY ("source_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_cache" ADD CONSTRAINT "translation_cache_target_language_code_fkey" FOREIGN KEY ("target_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "translation_cache" ADD CONSTRAINT "translation_cache_examples_language_code_fkey" FOREIGN KEY ("examples_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_learning_language_code_fkey" FOREIGN KEY ("learning_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_native_language_code_fkey" FOREIGN KEY ("native_language_code") REFERENCES "languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vocabulary_examples" ADD CONSTRAINT "vocabulary_examples_vocabulary_item_id_fkey" FOREIGN KEY ("vocabulary_item_id") REFERENCES "vocabulary_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_vocabulary_item_id_fkey" FOREIGN KEY ("vocabulary_item_id") REFERENCES "vocabulary_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_vocabulary_item_id_fkey" FOREIGN KEY ("vocabulary_item_id") REFERENCES "vocabulary_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "scenarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_states" ADD CONSTRAINT "review_states_vocabulary_item_id_user_id_fkey" FOREIGN KEY ("vocabulary_item_id", "user_id") REFERENCES "vocabulary_items"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_states" ADD CONSTRAINT "review_states_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_session_items" ADD CONSTRAINT "practice_session_items_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "practice_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_session_items" ADD CONSTRAINT "practice_session_items_vocabulary_item_id_fkey" FOREIGN KEY ("vocabulary_item_id") REFERENCES "vocabulary_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practice_session_items" ADD CONSTRAINT "practice_session_items_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_vocabulary_item_id_user_id_fkey" FOREIGN KEY ("vocabulary_item_id", "user_id") REFERENCES "vocabulary_items"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_session_item_id_fkey" FOREIGN KEY ("session_item_id") REFERENCES "practice_session_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_usage_logs" ADD CONSTRAINT "provider_usage_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ===========================================================================
-- Restricciones escritas a mano (Prisma no las declara).
-- Cada bloque apunta a su fila en docs/database/indexes-and-constraints.md y
-- se verifica en test/db/constraints.e2e-spec.ts.
-- "No en blanco" se expresa como `col ~ '[^[:space:]]'` (al menos un carácter que no
-- sea espacio en blanco): `trim()` de PostgreSQL solo quita espacios, no tabulaciones
-- ni saltos de línea.
-- ===========================================================================

-- --- CHECK -----------------------------------------------------------------

-- docs/database/indexes-and-constraints.md → languages_code_format
ALTER TABLE "languages" ADD CONSTRAINT "languages_code_format"
  CHECK ("code" ~ '^[a-z]{2,3}(-[A-Z]{2})?$');

-- docs/database/indexes-and-constraints.md → users_email_required
ALTER TABLE "users" ADD CONSTRAINT "users_email_required"
  CHECK ("is_demo" OR "email" IS NOT NULL);

-- docs/database/indexes-and-constraints.md → users_demo_expiry
ALTER TABLE "users" ADD CONSTRAINT "users_demo_expiry"
  CHECK ("is_demo" = ("demo_expires_at" IS NOT NULL));

-- docs/database/indexes-and-constraints.md → users_display_name_not_blank
ALTER TABLE "users" ADD CONSTRAINT "users_display_name_not_blank"
  CHECK ("display_name" ~ '[^[:space:]]');

-- docs/database/indexes-and-constraints.md → auth_sessions_expiry_order
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_expiry_order"
  CHECK ("expires_at" > "created_at");

-- docs/database/indexes-and-constraints.md → user_preferences_distinct_languages
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_distinct_languages"
  CHECK ("native_language_code" <> "learning_language_code");

-- docs/database/indexes-and-constraints.md → user_preferences_session_size
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_session_size"
  CHECK ("session_size" BETWEEN 3 AND 20);

-- docs/database/indexes-and-constraints.md → user_preferences_quiet_hours_pair
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_quiet_hours_pair"
  CHECK (("quiet_hours_start" IS NULL) = ("quiet_hours_end" IS NULL));

-- docs/database/indexes-and-constraints.md → translation_cache_distinct_languages
ALTER TABLE "translation_cache" ADD CONSTRAINT "translation_cache_distinct_languages"
  CHECK ("source_language_code" <> "target_language_code");

-- docs/database/indexes-and-constraints.md → translation_cache_hit_count
ALTER TABLE "translation_cache" ADD CONSTRAINT "translation_cache_hit_count"
  CHECK ("hit_count" >= 0);

-- docs/database/indexes-and-constraints.md → translation_cache_examples_language
ALTER TABLE "translation_cache" ADD CONSTRAINT "translation_cache_examples_language"
  CHECK ("examples_language_code" IN ("source_language_code", "target_language_code"));

-- docs/database/indexes-and-constraints.md → vocabulary_items_distinct_languages
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_distinct_languages"
  CHECK ("learning_language_code" <> "native_language_code");

-- docs/database/indexes-and-constraints.md → vocabulary_items_term_not_blank
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_term_not_blank"
  CHECK ("term" ~ '[^[:space:]]');

-- docs/database/indexes-and-constraints.md → vocabulary_items_meaning_not_blank
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_meaning_not_blank"
  CHECK ("meaning" ~ '[^[:space:]]');

-- docs/database/indexes-and-constraints.md → vocabulary_items_senses_array
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_senses_array"
  CHECK (jsonb_typeof("senses") = 'array');

-- docs/database/indexes-and-constraints.md → vocabulary_items_notes_length
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_notes_length"
  CHECK ("notes" IS NULL OR char_length("notes") <= 1000);

-- docs/database/indexes-and-constraints.md → vocabulary_items_origin
ALTER TABLE "vocabulary_items" ADD CONSTRAINT "vocabulary_items_origin"
  CHECK ("origin" IN ('provider', 'demo', 'manual'));

-- docs/database/indexes-and-constraints.md → vocabulary_examples_sentence_not_blank
ALTER TABLE "vocabulary_examples" ADD CONSTRAINT "vocabulary_examples_sentence_not_blank"
  CHECK ("sentence" ~ '[^[:space:]]');

-- docs/database/indexes-and-constraints.md → vocabulary_examples_position
ALTER TABLE "vocabulary_examples" ADD CONSTRAINT "vocabulary_examples_position"
  CHECK ("position" BETWEEN 0 AND 9);

-- docs/database/indexes-and-constraints.md → vocabulary_examples_origin
ALTER TABLE "vocabulary_examples" ADD CONSTRAINT "vocabulary_examples_origin"
  CHECK ("origin" IN ('provider', 'demo', 'manual'));

-- docs/database/indexes-and-constraints.md → scenarios_origin
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_origin"
  CHECK ("origin" IN ('provider', 'demo'));

-- docs/database/indexes-and-constraints.md → exercises_explanation_not_blank
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_explanation_not_blank"
  CHECK ("explanation" ~ '[^[:space:]]');

-- docs/database/indexes-and-constraints.md → exercises_difficulty
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_difficulty"
  CHECK ("difficulty" IS NULL OR "difficulty" BETWEEN 1 AND 5);

-- docs/database/indexes-and-constraints.md → exercises_origin
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_origin"
  CHECK ("origin" IN ('provider', 'demo', 'fallback'));

-- docs/database/indexes-and-constraints.md → exercises_times_served
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_times_served"
  CHECK ("times_served" >= 0);

-- docs/database/indexes-and-constraints.md → review_states_step
ALTER TABLE "review_states" ADD CONSTRAINT "review_states_step"
  CHECK ("step" BETWEEN 0 AND 19);

-- docs/database/indexes-and-constraints.md → review_states_counters
ALTER TABLE "review_states" ADD CONSTRAINT "review_states_counters"
  CHECK (
    "review_count" >= 0
    AND "correct_count" BETWEEN 0 AND "review_count"
    AND "lapse_count" >= 0
  );

-- docs/database/indexes-and-constraints.md → practice_sessions_counts
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_counts"
  CHECK (
    "planned_count" BETWEEN 1 AND 20
    AND "answered_count" BETWEEN 0 AND "planned_count"
    AND "correct_count" BETWEEN 0 AND "answered_count"
  );

-- docs/database/indexes-and-constraints.md → practice_sessions_completion
ALTER TABLE "practice_sessions" ADD CONSTRAINT "practice_sessions_completion"
  CHECK (("status" = 'in_progress') = ("completed_at" IS NULL));

-- docs/database/indexes-and-constraints.md → practice_session_items_position
ALTER TABLE "practice_session_items" ADD CONSTRAINT "practice_session_items_position"
  CHECK ("position" BETWEEN 0 AND 19);

-- docs/database/indexes-and-constraints.md → review_attempts_grade_consistency
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_grade_consistency"
  CHECK ("is_correct" OR "grade" = 'again');

-- docs/database/indexes-and-constraints.md → review_attempts_schedule_effect
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_schedule_effect"
  CHECK (
    "affects_schedule" = ("step_after" IS NOT NULL)
    AND "affects_schedule" = ("next_review_at_after" IS NOT NULL)
  );

-- docs/database/indexes-and-constraints.md → review_attempts_response_ms
ALTER TABLE "review_attempts" ADD CONSTRAINT "review_attempts_response_ms"
  CHECK ("response_ms" IS NULL OR "response_ms" BETWEEN 0 AND 3600000);

-- docs/database/indexes-and-constraints.md → provider_usage_logs_non_negative
ALTER TABLE "provider_usage_logs" ADD CONSTRAINT "provider_usage_logs_non_negative"
  CHECK (
    "latency_ms" >= 0
    AND ("input_tokens" IS NULL OR "input_tokens" >= 0)
    AND ("output_tokens" IS NULL OR "output_tokens" >= 0)
    AND ("estimated_cost_usd" IS NULL OR "estimated_cost_usd" >= 0)
    AND "attempts" BETWEEN 1 AND 5
  );

-- --- Índice único parcial --------------------------------------------------

-- docs/database/indexes-and-constraints.md → practice_sessions_one_in_progress
CREATE UNIQUE INDEX "practice_sessions_one_in_progress"
  ON "practice_sessions" ("user_id")
  WHERE "status" = 'in_progress';

-- --- Índices parciales -----------------------------------------------------

-- docs/database/indexes-and-constraints.md → review_states_due_idx
CREATE INDEX "review_states_due_idx"
  ON "review_states" ("user_id", "next_review_at")
  WHERE "is_suspended" = false;

-- docs/database/indexes-and-constraints.md → exercises_item_active_idx
CREATE INDEX "exercises_item_active_idx"
  ON "exercises" ("vocabulary_item_id", "times_served")
  WHERE "retired_at" IS NULL;

-- docs/database/indexes-and-constraints.md → users_demo_expires_idx
CREATE INDEX "users_demo_expires_idx"
  ON "users" ("demo_expires_at")
  WHERE "is_demo";
