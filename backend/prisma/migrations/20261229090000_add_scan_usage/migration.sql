-- CreateTable
CREATE TABLE "scan_usage" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "scan_usage_pkey" PRIMARY KEY ("user_id","day")
);

-- CreateIndex
CREATE INDEX "scan_usage_day_idx" ON "scan_usage"("day");

-- AddForeignKey
ALTER TABLE "scan_usage" ADD CONSTRAINT "scan_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
