PRAGMA foreign_keys=OFF;
BEGIN IMMEDIATE;

ALTER TABLE "Hub" ADD COLUMN "managementVersion" INTEGER NOT NULL DEFAULT 1 CHECK ("managementVersion" >= 1);

CREATE TABLE "HubServiceChange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hubId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "service" TEXT NOT NULL CHECK ("service" IN ('RENTAL', 'PARKING', 'CHARGING')),
    "fromStatus" TEXT NOT NULL CHECK ("fromStatus" IN ('AVAILABLE', 'RESTRICTED', 'SUSPENDED')),
    "toStatus" TEXT NOT NULL CHECK ("toStatus" IN ('AVAILABLE', 'RESTRICTED', 'SUSPENDED')),
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ("fromStatus" <> "toStatus"),
    CONSTRAINT "HubServiceChange_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "HubServiceChange_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "HubServiceChange_hubId_service_createdAt_idx" ON "HubServiceChange"("hubId", "service", "createdAt");

CREATE TABLE "TariffVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "service" TEXT NOT NULL CHECK ("service" IN ('PARKING', 'CHARGING', 'RENTAL')),
    "version" INTEGER NOT NULL CHECK ("version" >= 1),
    "amountVnd" INTEGER NOT NULL CHECK ("amountVnd" BETWEEN 0 AND 2147483647),
    "effectiveAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    CONSTRAINT "TariffVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "TariffVersion_service_version_key" ON "TariffVersion"("service", "version");
CREATE UNIQUE INDEX "TariffVersion_service_effectiveAt_key" ON "TariffVersion"("service", "effectiveAt");

INSERT INTO "TariffVersion" ("id", "service", "version", "amountVnd", "effectiveAt") VALUES
    ('demo-parking-v1', 'PARKING', 1, 10000, 0),
    ('demo-charging-v1', 'CHARGING', 1, 20000, 0),
    ('demo-rental-v1', 'RENTAL', 1, 30000, 0);

-- Widen the demo amount constraint for zero-price tariffs and keep previous charges byte-for-byte.
CREATE TABLE "new_PaymentCharge" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "facilityReservationId" TEXT,
    "rentalId" TEXT,
    "amountVnd" INTEGER NOT NULL CHECK ("amountVnd" BETWEEN 0 AND 2147483647),
    "tariffCode" TEXT NOT NULL,
    "tariffVersionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentCharge_source_check" CHECK (("facilityReservationId" IS NULL) <> ("rentalId" IS NULL)),
    CONSTRAINT "PaymentCharge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentCharge_facilityReservationId_fkey" FOREIGN KEY ("facilityReservationId") REFERENCES "FacilityReservation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentCharge_rentalId_fkey" FOREIGN KEY ("rentalId") REFERENCES "Rental" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PaymentCharge_tariffVersionId_fkey" FOREIGN KEY ("tariffVersionId") REFERENCES "TariffVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

INSERT INTO "new_PaymentCharge" ("id", "userId", "facilityReservationId", "rentalId", "amountVnd", "tariffCode", "createdAt")
SELECT "id", "userId", "facilityReservationId", "rentalId", "amountVnd", "tariffCode", "createdAt" FROM "PaymentCharge";
DROP TABLE "PaymentCharge";
ALTER TABLE "new_PaymentCharge" RENAME TO "PaymentCharge";

CREATE UNIQUE INDEX "PaymentCharge_facilityReservationId_key" ON "PaymentCharge"("facilityReservationId");
CREATE UNIQUE INDEX "PaymentCharge_rentalId_key" ON "PaymentCharge"("rentalId");
CREATE INDEX "PaymentCharge_userId_idx" ON "PaymentCharge"("userId");
CREATE INDEX "PaymentCharge_tariffVersionId_idx" ON "PaymentCharge"("tariffVersionId");

CREATE TEMP TABLE "migration_fk_guard" ("violations" INTEGER CHECK ("violations" = 0));
INSERT INTO "migration_fk_guard" SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE "migration_fk_guard";

COMMIT;
PRAGMA foreign_keys=ON;
