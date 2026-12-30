-- CreateTable
CREATE TABLE "ad_insight_reports" (
    "id" UUID NOT NULL,
    "ad_id" TEXT NOT NULL,
    "ad_name" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "advice" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_insight_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ad_insight_reports_ad_id_created_at_idx" ON "ad_insight_reports"("ad_id", "created_at");
