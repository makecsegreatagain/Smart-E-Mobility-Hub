BEGIN;

CREATE UNIQUE INDEX "Charger_hubId_parkingBayId_id_key" ON "Charger"("hubId", "parkingBayId", "id");

CREATE TABLE "FacilityReservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "vehicleType" TEXT NOT NULL CHECK ("vehicleType" IN ('ELECTRIC_BICYCLE', 'ELECTRIC_MOTORCYCLE')),
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "hubId" TEXT NOT NULL,
    "parkingBayId" TEXT NOT NULL,
    "chargerId" TEXT,
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "arrivalExpiresAt" DATETIME,
    "checkedInAt" DATETIME,
    "checkedOutAt" DATETIME,
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FacilityReservation_interval_check" CHECK ("startsAt" < "endsAt"),
    CONSTRAINT "FacilityReservation_package_check" CHECK (
        ("kind" = 'PARKING' AND "chargerId" IS NULL AND "arrivalExpiresAt" IS NOT NULL
            AND "startsAt" < "arrivalExpiresAt" AND "arrivalExpiresAt" <= "endsAt")
        OR ("kind" = 'CHARGING' AND "chargerId" IS NOT NULL AND "arrivalExpiresAt" IS NULL
            AND "status" IN ('CONFIRMED', 'CANCELLED'))
    ),
    CONSTRAINT "FacilityReservation_status_check" CHECK (
        ("status" IN ('CONFIRMED', 'CANCELLED') AND "checkedInAt" IS NULL AND "checkedOutAt" IS NULL)
        OR ("status" = 'CHECKED_IN' AND "checkedInAt" IS NOT NULL AND "checkedOutAt" IS NULL)
        OR ("status" = 'COMPLETED' AND "checkedInAt" IS NOT NULL AND "checkedOutAt" IS NOT NULL
            AND "checkedInAt" <= "checkedOutAt")
    ),
    CONSTRAINT "FacilityReservation_checkin_window_check" CHECK (
        "checkedInAt" IS NULL OR ("startsAt" <= "checkedInAt" AND "checkedInAt" < "arrivalExpiresAt")
    ),
    CONSTRAINT "FacilityReservation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FacilityReservation_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FacilityReservation_hubId_parkingBayId_fkey" FOREIGN KEY ("hubId", "parkingBayId") REFERENCES "ParkingBay" ("hubId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FacilityReservation_hubId_parkingBayId_chargerId_fkey" FOREIGN KEY ("hubId", "parkingBayId", "chargerId") REFERENCES "Charger" ("hubId", "parkingBayId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "FacilityReservation_userId_kind_idempotencyKey_key" ON "FacilityReservation"("userId", "kind", "idempotencyKey");
CREATE INDEX "FacilityReservation_userId_kind_createdAt_idx" ON "FacilityReservation"("userId", "kind", "createdAt");
CREATE INDEX "FacilityReservation_parkingBayId_status_startsAt_endsAt_idx" ON "FacilityReservation"("parkingBayId", "status", "startsAt", "endsAt");
CREATE INDEX "FacilityReservation_chargerId_status_startsAt_endsAt_idx" ON "FacilityReservation"("chargerId", "status", "startsAt", "endsAt");
CREATE UNIQUE INDEX "FacilityReservation_one_checkin_per_bay" ON "FacilityReservation"("parkingBayId") WHERE "status" = 'CHECKED_IN';

CREATE TABLE "PaymentCharge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "facilityReservationId" TEXT,
    "rentalId" TEXT,
    "amountVnd" INTEGER NOT NULL CHECK ("amountVnd" BETWEEN 1 AND 2147483647),
    "tariffCode" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentCharge_source_check" CHECK (("facilityReservationId" IS NULL) <> ("rentalId" IS NULL)),
    CONSTRAINT "PaymentCharge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentCharge_facilityReservationId_fkey" FOREIGN KEY ("facilityReservationId") REFERENCES "FacilityReservation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentCharge_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "Rental" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PaymentCharge_facilityReservationId_key" ON "PaymentCharge"("facilityReservationId");
CREATE UNIQUE INDEX "PaymentCharge_rentalId_key" ON "PaymentCharge"("rentalId");
CREATE INDEX "PaymentCharge_userId_idx" ON "PaymentCharge"("userId");

CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "chargeId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "resolvedAt" DATETIME,
    CONSTRAINT "PaymentTransaction_status_check" CHECK (
        ("status" = 'PENDING' AND "resolvedAt" IS NULL)
        OR ("status" IN ('PAID', 'FAILED', 'CANCELLED') AND "resolvedAt" IS NOT NULL)
    ),
    CONSTRAINT "PaymentTransaction_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "PaymentCharge" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PaymentTransaction_chargeId_idempotencyKey_key" ON "PaymentTransaction"("chargeId", "idempotencyKey");
CREATE INDEX "PaymentTransaction_chargeId_createdAt_idx" ON "PaymentTransaction"("chargeId", "createdAt");
CREATE UNIQUE INDEX "PaymentTransaction_one_pending_per_charge" ON "PaymentTransaction"("chargeId") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "PaymentTransaction_one_paid_per_charge" ON "PaymentTransaction"("chargeId") WHERE "status" = 'PAID';

COMMIT;
