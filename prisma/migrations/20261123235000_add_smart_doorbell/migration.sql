-- CreateTable
CREATE TABLE "Doorbell" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "entrance" TEXT NOT NULL DEFAULT 'Entrada Principal',
    "welcomeMessage" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "quietHoursStart" TEXT,
    "quietHoursEnd" TEXT,
    "qrCodeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Doorbell_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoorbellResident" (
    "id" TEXT NOT NULL,
    "doorbellId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'RESIDENT',
    "isNotifyEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DoorbellResident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoorbellDevice" (
    "id" TEXT NOT NULL,
    "residentId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "deviceType" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoorbellDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DoorbellCall" (
    "id" TEXT NOT NULL,
    "doorbellId" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RINGING',
    "answeredById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "durationSeconds" INTEGER NOT NULL DEFAULT 0,
    "visitorIpHash" TEXT,
    "visitorUserAgent" TEXT,
    "endReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DoorbellCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Doorbell_slug_key" ON "Doorbell"("slug");
CREATE UNIQUE INDEX "Doorbell_qrCodeId_key" ON "Doorbell"("qrCodeId");
CREATE INDEX "Doorbell_userId_idx" ON "Doorbell"("userId");
CREATE INDEX "Doorbell_slug_idx" ON "Doorbell"("slug");
CREATE INDEX "Doorbell_isActive_idx" ON "Doorbell"("isActive");

-- CreateIndex
CREATE INDEX "DoorbellResident_doorbellId_idx" ON "DoorbellResident"("doorbellId");
CREATE INDEX "DoorbellResident_email_idx" ON "DoorbellResident"("email");

-- CreateIndex
CREATE UNIQUE INDEX "DoorbellDevice_endpoint_key" ON "DoorbellDevice"("endpoint");
CREATE INDEX "DoorbellDevice_residentId_idx" ON "DoorbellDevice"("residentId");
CREATE INDEX "DoorbellDevice_endpoint_idx" ON "DoorbellDevice"("endpoint");

-- CreateIndex
CREATE UNIQUE INDEX "DoorbellCall_sessionToken_key" ON "DoorbellCall"("sessionToken");
CREATE INDEX "DoorbellCall_doorbellId_idx" ON "DoorbellCall"("doorbellId");
CREATE INDEX "DoorbellCall_sessionToken_idx" ON "DoorbellCall"("sessionToken");
CREATE INDEX "DoorbellCall_status_idx" ON "DoorbellCall"("status");
CREATE INDEX "DoorbellCall_createdAt_idx" ON "DoorbellCall"("createdAt");

-- AddForeignKey
ALTER TABLE "Doorbell" ADD CONSTRAINT "Doorbell_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Doorbell" ADD CONSTRAINT "Doorbell_qrCodeId_fkey" FOREIGN KEY ("qrCodeId") REFERENCES "QRCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoorbellResident" ADD CONSTRAINT "DoorbellResident_doorbellId_fkey" FOREIGN KEY ("doorbellId") REFERENCES "Doorbell"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoorbellDevice" ADD CONSTRAINT "DoorbellDevice_residentId_fkey" FOREIGN KEY ("residentId") REFERENCES "DoorbellResident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoorbellCall" ADD CONSTRAINT "DoorbellCall_doorbellId_fkey" FOREIGN KEY ("doorbellId") REFERENCES "Doorbell"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DoorbellCall" ADD CONSTRAINT "DoorbellCall_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "DoorbellResident"("id") ON DELETE SET NULL ON UPDATE CASCADE;
