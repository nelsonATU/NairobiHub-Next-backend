CREATE TABLE "MpesaSettings" (
    "id" TEXT NOT NULL DEFAULT 'primary',
    "encryptedCredentials" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MpesaSettings_pkey" PRIMARY KEY ("id")
);
