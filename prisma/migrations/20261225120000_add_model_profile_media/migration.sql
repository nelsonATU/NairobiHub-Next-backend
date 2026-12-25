ALTER TABLE "ModelProfile"
  ADD COLUMN "galleryImageUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "introVideoUrl" TEXT;
