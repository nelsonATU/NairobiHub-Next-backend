-- Agency membership and agency-level advert subscription support
CREATE TYPE "AgencyMembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'LEFT');
CREATE TYPE "AgencyMembershipRole" AS ENUM ('MEMBER', 'MANAGER');
CREATE TABLE "AgencyMembership" (
  "id" TEXT NOT NULL, "agencyId" TEXT NOT NULL, "modelProfileId" TEXT NOT NULL,
  "role" "AgencyMembershipRole" NOT NULL DEFAULT 'MEMBER',
  "status" "AgencyMembershipStatus" NOT NULL DEFAULT 'PENDING',
  "invitedById" TEXT, "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "respondedAt" TIMESTAMP(3),
  CONSTRAINT "AgencyMembership_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgencyMembership_agencyId_modelProfileId_key" ON "AgencyMembership"("agencyId", "modelProfileId");
CREATE INDEX "AgencyMembership_modelProfileId_status_idx" ON "AgencyMembership"("modelProfileId", "status");
CREATE INDEX "AgencyMembership_agencyId_status_idx" ON "AgencyMembership"("agencyId", "status");
ALTER TABLE "AgencyMembership" ADD CONSTRAINT "AgencyMembership_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgencyMembership" ADD CONSTRAINT "AgencyMembership_modelProfileId_fkey" FOREIGN KEY ("modelProfileId") REFERENCES "ModelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "AgencySubscription" (
  "id" TEXT NOT NULL, "agencyId" TEXT NOT NULL, "planId" TEXT NOT NULL,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
  "startsAt" TIMESTAMP(3), "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgencySubscription_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AgencySubscription_agencyId_status_expiresAt_idx" ON "AgencySubscription"("agencyId", "status", "expiresAt");
CREATE INDEX "AgencySubscription_status_expiresAt_idx" ON "AgencySubscription"("status", "expiresAt");
ALTER TABLE "AgencySubscription" ADD CONSTRAINT "AgencySubscription_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AgencySubscription" ADD CONSTRAINT "AgencySubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "AdvertPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
