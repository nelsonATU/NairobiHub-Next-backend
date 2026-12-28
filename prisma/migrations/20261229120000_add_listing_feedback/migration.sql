CREATE TYPE "FeedbackStatus" AS ENUM ('APPROVED', 'HIDDEN');
CREATE TYPE "FeedbackReportStatus" AS ENUM ('OPEN', 'REVIEWED', 'DISMISSED');

CREATE TABLE "ListingComment" (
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
CREATE TABLE "ListingReview" (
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
CREATE TABLE "FeedbackReport" (
  "id" TEXT NOT NULL,
  "commentId" TEXT,
  "reviewId" TEXT,
  "reason" TEXT NOT NULL,
  "status" "FeedbackReportStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeedbackReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ListingComment_listingId_status_createdAt_idx" ON "ListingComment"("listingId", "status", "createdAt");
CREATE INDEX "ListingComment_parentId_status_idx" ON "ListingComment"("parentId", "status");
CREATE INDEX "ListingReview_listingId_status_createdAt_idx" ON "ListingReview"("listingId", "status", "createdAt");
CREATE INDEX "ListingReview_authorEmail_createdAt_idx" ON "ListingReview"("authorEmail", "createdAt");
CREATE INDEX "FeedbackReport_status_createdAt_idx" ON "FeedbackReport"("status", "createdAt");
CREATE INDEX "FeedbackReport_commentId_idx" ON "FeedbackReport"("commentId");
CREATE INDEX "FeedbackReport_reviewId_idx" ON "FeedbackReport"("reviewId");
ALTER TABLE "ListingComment" ADD CONSTRAINT "ListingComment_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListingComment" ADD CONSTRAINT "ListingComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ListingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListingReview" ADD CONSTRAINT "ListingReview_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "ListingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeedbackReport" ADD CONSTRAINT "FeedbackReport_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "ListingReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;
