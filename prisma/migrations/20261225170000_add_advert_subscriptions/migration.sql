CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED');

ALTER TABLE "Listing"
  ADD COLUMN "meetingOptions" TEXT[] NOT NULL DEFAULT ARRAY['INCALL', 'OUTCALL']::TEXT[],
  ADD COLUMN "incallRate" INTEGER,
  ADD COLUMN "outcallRate" INTEGER,
  ADD COLUMN "isPublished" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "AdvertPlan" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "priceKsh" INTEGER NOT NULL,
  "durationDays" INTEGER NOT NULL,
  "maxActiveAdverts" INTEGER NOT NULL DEFAULT 1,
  "maxGalleryImages" INTEGER NOT NULL DEFAULT 10,
  "maxVideos" INTEGER NOT NULL DEFAULT 5,
  "featuredPlacement" BOOLEAN NOT NULL DEFAULT false,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdvertPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdvertSubscription" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
  "startsAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdvertSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdvertPayment" (
  "id" TEXT NOT NULL,
  "subscriptionId" TEXT NOT NULL,
  "amountKsh" INTEGER NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "provider" TEXT NOT NULL DEFAULT 'MPESA',
  "phoneNumber" TEXT NOT NULL,
  "checkoutRequestId" TEXT,
  "merchantRequestId" TEXT,
  "mpesaReceiptNumber" TEXT,
  "resultCode" INTEGER,
  "resultDescription" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdvertPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdvertPlan_slug_key" ON "AdvertPlan"("slug");
CREATE INDEX "AdvertPlan_isActive_sortOrder_idx" ON "AdvertPlan"("isActive", "sortOrder");
CREATE INDEX "AdvertSubscription_listingId_status_expiresAt_idx" ON "AdvertSubscription"("listingId", "status", "expiresAt");
CREATE INDEX "AdvertSubscription_status_expiresAt_idx" ON "AdvertSubscription"("status", "expiresAt");
CREATE UNIQUE INDEX "AdvertPayment_checkoutRequestId_key" ON "AdvertPayment"("checkoutRequestId");
CREATE UNIQUE INDEX "AdvertPayment_mpesaReceiptNumber_key" ON "AdvertPayment"("mpesaReceiptNumber");
CREATE INDEX "AdvertPayment_subscriptionId_status_idx" ON "AdvertPayment"("subscriptionId", "status");

ALTER TABLE "AdvertSubscription" ADD CONSTRAINT "AdvertSubscription_listingId_fkey"
  FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdvertSubscription" ADD CONSTRAINT "AdvertSubscription_planId_fkey"
  FOREIGN KEY ("planId") REFERENCES "AdvertPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AdvertPayment" ADD CONSTRAINT "AdvertPayment_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "AdvertSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Convert existing model profiles into draft adverts so they appear in the model dashboard.
WITH new_listings AS (
  INSERT INTO "Listing" (
    "id", "slug", "name", "shortDescription", "description", "listingType", "status",
    "gender", "orientation", "interestedIn", "age", "heightCm", "weightKg", "nationality",
    "phone", "whatsapp", "county", "area", "services", "workingDays", "workingHours",
    "ownerId", "agencyId", "meetingOptions", "incallRate", "outcallRate", "isPublished",
    "createdAt", "updatedAt"
  )
  SELECT
    md5(random()::text || clock_timestamp()::text || mp."id"),
    COALESCE(NULLIF(trim(both '-' from regexp_replace(lower(mp."displayName"), '[^a-z0-9]+', '-', 'g')), ''), 'advert')
      || '-' || substr(mp."userId", 1, 6),
    mp."displayName", mp."shortDescription", mp."description",
    CASE WHEN ag."id" IS NULL THEN 'INDEPENDENT'::"ListingType" ELSE 'AGENCY'::"ListingType" END,
    'PENDING'::"ListingStatus",
    mp."gender", mp."orientation", mp."interestedIn", mp."age", mp."heightCm", mp."weightKg",
    mp."nationality", mp."phone", mp."whatsapp", mp."county", mp."area",
    mp."services", mp."workingDays", mp."workingHours",
    mp."userId", ag."id", mp."meetingOptions", mp."incallRate", mp."outcallRate", false,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  FROM "ModelProfile" mp
  LEFT JOIN "Agency" ag ON ag."ownerId" = mp."userId"
  WHERE NOT EXISTS (SELECT 1 FROM "Listing" l WHERE l."ownerId" = mp."userId")
  RETURNING "id", "ownerId"
)
INSERT INTO "ListingMedia" ("id", "url", "type", "sortOrder", "listingId", "createdAt")
SELECT
  md5(random()::text || clock_timestamp()::text || nl."id" || media.url),
  media.url, media.kind::"MediaType", media.sort_order, nl."id", CURRENT_TIMESTAMP
FROM new_listings nl
JOIN "ModelProfile" mp ON mp."userId" = nl."ownerId"
CROSS JOIN LATERAL (
  SELECT mp."profilePhotoUrl" AS url, 'IMAGE' AS kind, 0 AS sort_order
  WHERE mp."profilePhotoUrl" IS NOT NULL AND mp."profilePhotoUrl" <> ''
  UNION ALL
  SELECT item.url, 'IMAGE', item.ordinality::INTEGER
  FROM unnest(mp."galleryImageUrls") WITH ORDINALITY AS item(url, ordinality)
  UNION ALL
  SELECT item.url, 'VIDEO', item.ordinality::INTEGER
  FROM unnest(mp."portfolioVideoUrls") WITH ORDINALITY AS item(url, ordinality)
) AS media;
