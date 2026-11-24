BEGIN;

ALTER TABLE "Vehicle"
ADD COLUMN "parkingBayId" TEXT REFERENCES "ParkingBay"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE UNIQUE INDEX "Vehicle_parkingBayId_key" ON "Vehicle"("parkingBayId");

-- Keep the additive Vehicle migration while constraining parking assignments to the same Hub.
CREATE TRIGGER "Vehicle_parkingBay_hub_insert_check"
BEFORE INSERT ON "Vehicle"
FOR EACH ROW WHEN NEW."parkingBayId" IS NOT NULL
    AND NOT EXISTS (
        SELECT 1 FROM "ParkingBay" WHERE "id" = NEW."parkingBayId" AND "hubId" = NEW."hubId"
    )
BEGIN
    SELECT RAISE(ABORT, 'Vehicle parking bay must be at the same Hub');
END;

CREATE TRIGGER "Vehicle_parkingBay_hub_update_check"
BEFORE UPDATE OF "hubId", "parkingBayId" ON "Vehicle"
FOR EACH ROW WHEN NEW."parkingBayId" IS NOT NULL
    AND NOT EXISTS (
        SELECT 1 FROM "ParkingBay" WHERE "id" = NEW."parkingBayId" AND "hubId" = NEW."hubId"
    )
BEGIN
    SELECT RAISE(ABORT, 'Vehicle parking bay must be at the same Hub');
END;

CREATE TRIGGER "ParkingBay_assigned_vehicle_hub_check"
BEFORE UPDATE OF "hubId" ON "ParkingBay"
FOR EACH ROW WHEN EXISTS (
    SELECT 1 FROM "Vehicle" WHERE "parkingBayId" = OLD."id" AND "hubId" <> NEW."hubId"
)
BEGIN
    SELECT RAISE(ABORT, 'An assigned parking bay must stay at its vehicle Hub');
END;

CREATE TABLE "Booking" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "pickupHubId" TEXT NOT NULL,
    "returnHubId" TEXT NOT NULL,
    "returnBayId" TEXT NOT NULL,
    "startsAt" DATETIME NOT NULL,
    "endsAt" DATETIME NOT NULL,
    "pickupExpiresAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED' CHECK ("status" IN ('CONFIRMED', 'CANCELLED', 'ACTIVE', 'COMPLETED')),
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Booking_pickup_window_check" CHECK ("startsAt" < "pickupExpiresAt" AND "pickupExpiresAt" <= "endsAt"),
    CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Booking_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Booking_pickupHubId_fkey" FOREIGN KEY ("pickupHubId") REFERENCES "Hub"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Booking_returnHubId_fkey" FOREIGN KEY ("returnHubId") REFERENCES "Hub"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Booking_returnHubId_returnBayId_fkey" FOREIGN KEY ("returnHubId", "returnBayId") REFERENCES "ParkingBay"("hubId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Booking_userId_idempotencyKey_key" ON "Booking"("userId", "idempotencyKey");
CREATE INDEX "Booking_userId_startsAt_idx" ON "Booking"("userId", "startsAt");
CREATE INDEX "Booking_vehicleId_status_startsAt_idx" ON "Booking"("vehicleId", "status", "startsAt");
CREATE INDEX "Booking_returnBayId_status_pickupExpiresAt_idx" ON "Booking"("returnBayId", "status", "pickupExpiresAt");
CREATE UNIQUE INDEX "Booking_active_vehicle_key" ON "Booking"("vehicleId") WHERE "status" = 'ACTIVE';

CREATE TABLE "Rental" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bookingId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL,
    "returnedAt" DATETIME,
    CONSTRAINT "Rental_time_order_check" CHECK ("returnedAt" IS NULL OR "returnedAt" >= "startedAt"),
    CONSTRAINT "Rental_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Rental_bookingId_key" ON "Rental"("bookingId");

COMMIT;
