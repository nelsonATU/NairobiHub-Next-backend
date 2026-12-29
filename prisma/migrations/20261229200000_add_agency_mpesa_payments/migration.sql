-- Track Daraja STK Push payments independently for agency-level subscriptions.
CREATE TABLE "AgencyPayment" (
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
  CONSTRAINT "AgencyPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AgencyPayment_checkoutRequestId_key" ON "AgencyPayment"("checkoutRequestId");
CREATE UNIQUE INDEX "AgencyPayment_mpesaReceiptNumber_key" ON "AgencyPayment"("mpesaReceiptNumber");
CREATE INDEX "AgencyPayment_subscriptionId_status_idx" ON "AgencyPayment"("subscriptionId", "status");
ALTER TABLE "AgencyPayment" ADD CONSTRAINT "AgencyPayment_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "AgencySubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
