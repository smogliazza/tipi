-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN     "last_reminder_on" DATE;

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" VARCHAR(2048) NOT NULL,
    "keys_encrypted" VARCHAR(512) NOT NULL,
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_success_at" TIMESTAMPTZ(3),
    "failure_count" SMALLINT NOT NULL DEFAULT 0,
    "disabled_at" TIMESTAMPTZ(3),

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions"("user_id");

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- docs/database/indexes-and-constraints.md → push_subscriptions_endpoint_https
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_endpoint_https"
  CHECK ("endpoint" ~ '^https://');

-- docs/database/indexes-and-constraints.md → push_subscriptions_failure_count
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_failure_count"
  CHECK ("failure_count" >= 0);
