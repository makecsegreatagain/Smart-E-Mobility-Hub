BEGIN;

ALTER TABLE "Hub" ADD COLUMN "chargingMaxWatts" INTEGER NOT NULL DEFAULT 2000 CHECK ("chargingMaxWatts" > 0);
ALTER TABLE "Hub" ADD COLUMN "chargingPlanVersion" INTEGER NOT NULL DEFAULT 1 CHECK ("chargingPlanVersion" >= 1);
ALTER TABLE "Charger" ADD COLUMN "maxPowerWatts" INTEGER NOT NULL DEFAULT 1500 CHECK ("maxPowerWatts" > 0);

CREATE TABLE "VehicleTransfer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "vehicleId" TEXT NOT NULL,
    "sourceHubId" TEXT NOT NULL,
    "destinationHubId" TEXT NOT NULL,
    "destinationBayId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "reason" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "distanceKm" REAL NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("sourceHubId" <> "destinationHubId" AND "priority" >= 0 AND "distanceKm" >= 0 AND "version" >= 1),
    CHECK ("status" IN ('PROPOSED','APPROVED','IN_PROGRESS','COMPLETED','REJECTED','CANCELLED')),
    CHECK ("status" NOT IN ('APPROVED','IN_PROGRESS','COMPLETED') OR "destinationBayId" IS NOT NULL),
    CONSTRAINT "VehicleTransfer_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "VehicleTransfer_sourceHubId_fkey" FOREIGN KEY ("sourceHubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "VehicleTransfer_destinationHubId_fkey" FOREIGN KEY ("destinationHubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "VehicleTransfer_destinationHubId_destinationBayId_fkey" FOREIGN KEY ("destinationHubId", "destinationBayId") REFERENCES "ParkingBay" ("hubId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "TransferStatusHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transferId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ("version" >= 1 AND "status" IN ('PROPOSED','APPROVED','IN_PROGRESS','COMPLETED','REJECTED','CANCELLED')),
    CONSTRAINT "TransferStatusHistory_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "VehicleTransfer" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TransferStatusHistory_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ChargingAllocation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reservationId" TEXT NOT NULL,
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "powerWatts" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ("startsAt" < "endsAt" AND "powerWatts" BETWEEN 1 AND 2147483647),
    CONSTRAINT "ChargingAllocation_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "FacilityReservation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ChargingSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reservationId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CHARGING',
    "startedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "releasedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK (("status" = 'CHARGING' AND "endedAt" IS NULL AND "releasedAt" IS NULL) OR
        ("status" IN ('COMPLETED','INTERRUPTED') AND "endedAt" IS NOT NULL AND "endedAt" >= "startedAt"
        AND ("releasedAt" IS NULL OR "releasedAt" >= "endedAt"))),
    CONSTRAINT "ChargingSession_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "FacilityReservation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ServiceNotice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "targetUserId" TEXT,
    "targetHubId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("version" >= 1 AND "status" IN ('DRAFT','PUBLISHED','WITHDRAWN')),
    CHECK (("scope" = 'ALL_USERS' AND "targetUserId" IS NULL AND "targetHubId" IS NULL)
        OR ("scope" = 'USER' AND "targetUserId" IS NOT NULL AND "targetHubId" IS NULL)
        OR ("scope" = 'HUB' AND "targetUserId" IS NULL AND "targetHubId" IS NOT NULL)),
    CONSTRAINT "ServiceNotice_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ServiceNotice_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ServiceNotice_targetHubId_fkey" FOREIGN KEY ("targetHubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ServiceNoticeHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "noticeId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "targetUserId" TEXT,
    "targetHubId" TEXT,
    "version" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ("version" >= 1 AND "status" IN ('DRAFT','PUBLISHED','WITHDRAWN')),
    CHECK (("scope" = 'ALL_USERS' AND "targetUserId" IS NULL AND "targetHubId" IS NULL)
        OR ("scope" = 'USER' AND "targetUserId" IS NOT NULL AND "targetHubId" IS NULL)
        OR ("scope" = 'HUB' AND "targetUserId" IS NULL AND "targetHubId" IS NOT NULL)),
    CONSTRAINT "ServiceNoticeHistory_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "ServiceNotice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceNoticeHistory_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "VehicleTransfer_status_createdAt_idx" ON "VehicleTransfer"("status", "createdAt");

CREATE INDEX "VehicleTransfer_vehicleId_status_idx" ON "VehicleTransfer"("vehicleId", "status");

CREATE INDEX "VehicleTransfer_destinationBayId_status_idx" ON "VehicleTransfer"("destinationBayId", "status");

CREATE UNIQUE INDEX "TransferStatusHistory_transferId_version_key" ON "TransferStatusHistory"("transferId", "version");

CREATE INDEX "ChargingAllocation_reservationId_startsAt_endsAt_idx" ON "ChargingAllocation"("reservationId", "startsAt", "endsAt");

CREATE UNIQUE INDEX "ChargingSession_reservationId_key" ON "ChargingSession"("reservationId");

CREATE INDEX "ChargingSession_status_startedAt_idx" ON "ChargingSession"("status", "startedAt");

CREATE INDEX "ServiceNotice_status_updatedAt_idx" ON "ServiceNotice"("status", "updatedAt");

CREATE UNIQUE INDEX "ServiceNotice_authorId_idempotencyKey_key" ON "ServiceNotice"("authorId", "idempotencyKey");

CREATE UNIQUE INDEX "ServiceNoticeHistory_noticeId_version_key" ON "ServiceNoticeHistory"("noticeId", "version");

CREATE UNIQUE INDEX "VehicleTransfer_one_open_per_vehicle"
ON "VehicleTransfer"("vehicleId") WHERE "status" IN ('PROPOSED','APPROVED','IN_PROGRESS');

CREATE UNIQUE INDEX "VehicleTransfer_one_live_hold_per_destination"
ON "VehicleTransfer"("destinationBayId") WHERE "status" IN ('APPROVED','IN_PROGRESS');

CREATE TRIGGER "ChargingAllocation_reservation_window_insert"
BEFORE INSERT ON "ChargingAllocation"
FOR EACH ROW WHEN NOT EXISTS (
    SELECT 1 FROM "FacilityReservation"
    WHERE "id" = NEW."reservationId" AND "kind" = 'CHARGING'
      AND NEW."startsAt" >= "startsAt" AND NEW."endsAt" <= "endsAt"
)
BEGIN
    SELECT RAISE(ABORT, 'Charging allocation must stay within its charging reservation');
END;

CREATE TRIGGER "ChargingAllocation_reservation_window_update"
BEFORE UPDATE OF "reservationId", "startsAt", "endsAt" ON "ChargingAllocation"
FOR EACH ROW WHEN NOT EXISTS (
    SELECT 1 FROM "FacilityReservation"
    WHERE "id" = NEW."reservationId" AND "kind" = 'CHARGING'
      AND NEW."startsAt" >= "startsAt" AND NEW."endsAt" <= "endsAt"
)
BEGIN
    SELECT RAISE(ABORT, 'Charging allocation must stay within its charging reservation');
END;

CREATE TRIGGER "ChargingSession_reservation_window_insert"
BEFORE INSERT ON "ChargingSession"
FOR EACH ROW WHEN NOT EXISTS (
    SELECT 1 FROM "FacilityReservation"
    WHERE "id" = NEW."reservationId" AND "kind" = 'CHARGING'
      AND NEW."startedAt" >= "startsAt" AND NEW."startedAt" < "endsAt"
)
BEGIN
    SELECT RAISE(ABORT, 'Charging session must start within its charging reservation');
END;

COMMIT;
