CREATE TYPE "TrendingVideoStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TABLE "TrendingVideo" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "videoUrl" TEXT NOT NULL,
  "thumbnailUrl" TEXT,
  "status" "TrendingVideoStatus" NOT NULL DEFAULT 'DRAFT',
  "priority" INTEGER NOT NULL DEFAULT 0,
  "impressionCount" INTEGER NOT NULL DEFAULT 0,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrendingVideo_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TrendingVideo_status_priority_createdAt_idx" ON "TrendingVideo"("status", "priority", "createdAt");
CREATE INDEX "TrendingVideo_createdById_idx" ON "TrendingVideo"("createdById");
ALTER TABLE "TrendingVideo" ADD CONSTRAINT "TrendingVideo_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
