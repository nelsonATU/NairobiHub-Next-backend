ALTER TABLE "AdvertPlan" ADD COLUMN "agencyOnly" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "AdvertPlan_agencyOnly_isActive_sortOrder_idx" ON "AdvertPlan"("agencyOnly", "isActive", "sortOrder");
