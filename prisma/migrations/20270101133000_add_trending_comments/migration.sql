CREATE TABLE "TrendingComment" (
  "id" TEXT NOT NULL,
  "postId" TEXT NOT NULL,
  "parentId" TEXT,
  "authorName" TEXT NOT NULL,
  "authorEmail" TEXT,
  "content" TEXT NOT NULL,
  "status" "FeedbackStatus" NOT NULL DEFAULT 'APPROVED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrendingComment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrendingComment_postId_status_createdAt_idx" ON "TrendingComment"("postId", "status", "createdAt");
CREATE INDEX "TrendingComment_parentId_status_idx" ON "TrendingComment"("parentId", "status");
ALTER TABLE "TrendingComment" ADD CONSTRAINT "TrendingComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TrendingVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrendingComment" ADD CONSTRAINT "TrendingComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "TrendingComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
