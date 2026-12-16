-- AlterTable: User (free dynamic QR slot + UTM attribution)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "freeDynamicQrId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "utmSource" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "utmMedium" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "utmCampaign" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "utmTerm" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "utmContent" TEXT;

-- AlterTable: UserSettings (WhatsApp expiration notification consent)
ALTER TABLE "UserSettings" ADD COLUMN IF NOT EXISTS "whatsappConsent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "UserSettings" ADD COLUMN IF NOT EXISTS "whatsappConsentAt" TIMESTAMP(3);

-- AlterTable: Plan (maxDynamicQRs for FREE plan slot)
ALTER TABLE "Plan" ADD COLUMN IF NOT EXISTS "maxDynamicQRs" INTEGER;

-- Update commercial plan definitions (FREE: 1 active dynamic + 5 active static, basic analytics)
UPDATE "Plan"
SET
  "maxQRCodes" = 5,
  "maxQRCodesYear" = 5,
  "maxDynamicQRs" = 1,
  "dynamicQRs" = true,
  "analytics" = true,
  "exportSvg" = false,
  "exportPdf" = false,
  "customLogo" = false,
  "campaigns" = false
WHERE "name" = 'FREE';

UPDATE "Plan"
SET
  "priceMonth" = 19.9,
  "priceYear" = 99.0,
  "maxQRCodes" = 15,
  "maxQRCodesYear" = 15,
  "maxDynamicQRs" = NULL,
  "dynamicQRs" = true,
  "analytics" = true,
  "exportSvg" = true,
  "exportPdf" = true,
  "customLogo" = true,
  "campaigns" = true
WHERE "name" = 'PRO';

UPDATE "Plan"
SET
  "priceMonth" = 29.9,
  "priceYear" = 199.0,
  "maxQRCodes" = 999999,
  "maxQRCodesYear" = 999999,
  "maxDynamicQRs" = NULL,
  "dynamicQRs" = true,
  "analytics" = true,
  "exportSvg" = true,
  "exportPdf" = true,
  "customLogo" = true,
  "campaigns" = true
WHERE "name" = 'BUSINESS';

-- AlterTable: Subscription (payment metadata & expiration reminders tracking)
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "lastPaymentId" TEXT;
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "lastPaidAt" TIMESTAMP(3);
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "lastBillingCycle" TEXT;
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "lastAmountPaid" DOUBLE PRECISION;
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "reminderStagesSent" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "reminderPeriodRef" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Subscription_currentPeriodEnd_idx" ON "Subscription"("currentPeriodEnd");

-- CreateTable: RefundRequest (7-day guarantee manual processing ledger)
CREATE TABLE IF NOT EXISTS "RefundRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "paymentId" TEXT NOT NULL,
    "planName" TEXT,
    "amountPaid" DOUBLE PRECISION,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3) NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "adminNotes" TEXT,

    CONSTRAINT "RefundRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RefundRequest_paymentId_key" ON "RefundRequest"("paymentId");
CREATE INDEX IF NOT EXISTS "RefundRequest_userId_idx" ON "RefundRequest"("userId");
CREATE INDEX IF NOT EXISTS "RefundRequest_status_idx" ON "RefundRequest"("status");
CREATE INDEX IF NOT EXISTS "RefundRequest_requestedAt_idx" ON "RefundRequest"("requestedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'RefundRequest_userId_fkey'
  ) THEN
    ALTER TABLE "RefundRequest" ADD CONSTRAINT "RefundRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
