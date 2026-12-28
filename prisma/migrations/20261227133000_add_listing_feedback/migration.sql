CREATE TYPE "FeedbackStatus" AS ENUM ('PENDING', 'APPROVED', 'HIDDEN', 'REJECTED');
CREATE TYPE "FeedbackReportStatus" AS ENUM ('OPEN', 'REVIEWED', 'DISMISSED');

CREATE TABLE "ListingComment" (
  "id" TEXT NOT NULL,
  "listingId" TEXT,
  "agencyId" TEXT,
  "parentId" TEXT,
  "authorName" TEXT NOT NULL,
  "authorEmail" TEXT,
  "content" VARCHAR(1500) NOT NULL,
  "isOwnerReply" BOOLEAN NOT NULL DEFAULT false,
  "status" "FeedbackStatus" NOT NULL DEFAULT 'PENDING',
  "authorIpHash" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ListingComment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ListingComment_target_check" CHECK (("listingId" IS NOT NULL) <> ("agencyId" IS NOT NULL)),
  CONSTRAINT "ListingComment_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ListingComment_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ListingComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ListingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ListingComment_listingId_status_createdAt_idx" ON "ListingComment"("listingId", "status", "createdAt");
CREATE INDEX "ListingComment_agencyId_status_createdAt_idx" ON "ListingComment"("agencyId", "status", "createdAt");
CREATE INDEX "ListingComment_parentId_createdAt_idx" ON "ListingComment"("parentId", "createdAt");
CREATE INDEX "ListingComment_authorIpHash_createdAt_idx" ON "ListingComment"("authorIpHash", "createdAt");

CREATE TABLE "ListingReview" (
  "id" TEXT NOT NULL,
  "listingId" TEXT,
  "agencyId" TEXT,
  "authorName" TEXT NOT NULL,
  "authorEmail" TEXT,
  "rating" INTEGER NOT NULL,
  "title" VARCHAR(100),
  "content" VARCHAR(1500) NOT NULL,
  "status" "FeedbackStatus" NOT NULL DEFAULT 'PENDING',
  "authorIpHash" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ListingReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ListingReview_rating_check" CHECK ("rating" >= 1 AND "rating" <= 5),
  CONSTRAINT "ListingReview_target_check" CHECK (("listingId" IS NOT NULL) <> ("agencyId" IS NOT NULL)),
  CONSTRAINT "ListingReview_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ListingReview_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ListingReview_listingId_status_createdAt_idx" ON "ListingReview"("listingId", "status", "createdAt");
CREATE INDEX "ListingReview_agencyId_status_createdAt_idx" ON "ListingReview"("agencyId", "status", "createdAt");
CREATE INDEX "ListingReview_authorIpHash_createdAt_idx" ON "ListingReview"("authorIpHash", "createdAt");

CREATE TABLE "FeedbackReport" (
  "id" TEXT NOT NULL,
  "commentId" TEXT,
  "reviewId" TEXT,
  "reporterName" TEXT,
  "reporterEmail" TEXT,
  "reason" VARCHAR(500) NOT NULL,
  "reporterIpHash" TEXT,
  "status" "FeedbackReportStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FeedbackReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FeedbackReport_target_check" CHECK (("commentId" IS NOT NULL) <> ("reviewId" IS NOT NULL)),
  CONSTRAINT "FeedbackReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "ListingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FeedbackReport_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ListingReview"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "FeedbackReport_commentId_status_idx" ON "FeedbackReport"("commentId", "status");
CREATE INDEX "FeedbackReport_reviewId_status_idx" ON "FeedbackReport"("reviewId", "status");
CREATE INDEX "FeedbackReport_reporterIpHash_createdAt_idx" ON "FeedbackReport"("reporterIpHash", "createdAt");
