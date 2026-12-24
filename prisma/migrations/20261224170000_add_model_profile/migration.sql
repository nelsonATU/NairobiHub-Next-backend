CREATE TABLE "ModelProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "shortDescription" TEXT,
    "description" TEXT,
    "gender" "Gender",
    "orientation" "Orientation",
    "interestedIn" "Interest",
    "age" INTEGER,
    "heightCm" INTEGER,
    "weightKg" INTEGER,
    "bodyType" TEXT,
    "nationality" TEXT,
    "phone" TEXT,
    "whatsapp" TEXT,
    "county" TEXT,
    "area" TEXT,
    "services" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "workingDays" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "workingHours" TEXT,
    "profilePhotoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModelProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ModelProfile_userId_key" ON "ModelProfile"("userId");

ALTER TABLE "ModelProfile"
ADD CONSTRAINT "ModelProfile_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
