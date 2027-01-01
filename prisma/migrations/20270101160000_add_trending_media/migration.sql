CREATE TABLE "TrendingMedia" (
  "id" TEXT NOT NULL,
  "postId" TEXT NOT NULL,
  "type" "MediaType" NOT NULL,
  "url" TEXT NOT NULL,
  "description" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrendingMedia_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrendingMedia_postId_sortOrder_createdAt_idx" ON "TrendingMedia"("postId", "sortOrder", "createdAt");
ALTER TABLE "TrendingMedia" ADD CONSTRAINT "TrendingMedia_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TrendingVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
