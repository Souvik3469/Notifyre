-- AlterTable
ALTER TABLE "user_preferences" ADD COLUMN     "frequency" TEXT NOT NULL DEFAULT 'INSTANT';

-- CreateTable
CREATE TABLE "pending_digest_items" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "notification_type" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "notification_id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),

    CONSTRAINT "pending_digest_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pending_digest_items_project_id_user_id_notification_type_c_idx" ON "pending_digest_items"("project_id", "user_id", "notification_type", "channel", "processed_at");

-- AddForeignKey
ALTER TABLE "pending_digest_items" ADD CONSTRAINT "pending_digest_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pending_digest_items" ADD CONSTRAINT "pending_digest_items_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
