-- Idempotent DDL allows recovery when a prior production attempt created enum types before failing.
DO $$ BEGIN
  CREATE TYPE "FeedbackStatus" AS ENUM ('APPROVED', 'HIDDEN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "FeedbackReportStatus" AS ENUM ('OPEN', 'REVIEWED', 'DISMISSED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ListingComment" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "parentId" TEXT,
  "authorName" TEXT NOT NULL,
  "authorEmail" TEXT,
  "content" TEXT NOT NULL,
  "isOwnerReply" BOOLEAN NOT NULL DEFAULT false,
  "status" "FeedbackStatus" NOT NULL DEFAULT 'APPROVED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ListingComment_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "ListingReview" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "authorName" TEXT NOT NULL,
  "authorEmail" TEXT,
  "rating" INTEGER NOT NULL,
  "title" TEXT,
  "content" TEXT NOT NULL,
  "status" "FeedbackStatus" NOT NULL DEFAULT 'APPROVED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ListingReview_pkey" PRIMARY KEY ("id")
);
CREATE TABLE IF NOT EXISTS "FeedbackReport" (
  "id" TEXT NOT NULL,
  "commentId" TEXT,
  "reviewId" TEXT,
  "reason" TEXT NOT NULL,
  "status" "FeedbackReportStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeedbackReport_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ListingComment_listingId_status_createdAt_idx" ON "ListingComment"("listingId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "ListingComment_parentId_status_idx" ON "ListingComment"("parentId", "status");
CREATE INDEX IF NOT EXISTS "ListingReview_listingId_status_createdAt_idx" ON "ListingReview"("listingId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "ListingReview_authorEmail_createdAt_idx" ON "ListingReview"("authorEmail", "createdAt");
CREATE INDEX IF NOT EXISTS "FeedbackReport_status_createdAt_idx" ON "FeedbackReport"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "FeedbackReport_commentId_idx" ON "FeedbackReport"("commentId");
CREATE INDEX IF NOT EXISTS "FeedbackReport_reviewId_idx" ON "FeedbackReport"("reviewId");

DO $$ BEGIN
  ALTER TABLE "ListingComment" ADD CONSTRAINT "ListingComment_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "ListingComment" ADD CONSTRAINT "ListingComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ListingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "ListingReview" ADD CONSTRAINT "ListingReview_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "ListingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ListingReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
