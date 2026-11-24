CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "Hub" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "kind" TEXT NOT NULL,
    "rentalStatus" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "parkingStatus" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "chargingStatus" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hubId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "batteryLevel" INTEGER NOT NULL CHECK ("batteryLevel" BETWEEN 0 AND 100),
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Vehicle_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ParkingBay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hubId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ParkingBay_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "Charger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hubId" TEXT NOT NULL,
    "parkingBayId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Charger_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Charger_hubId_parkingBayId_fkey" FOREIGN KEY ("hubId", "parkingBayId") REFERENCES "ParkingBay" ("hubId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Hub_slug_key" ON "Hub"("slug");
CREATE UNIQUE INDEX "Vehicle_code_key" ON "Vehicle"("code");
CREATE INDEX "Vehicle_hubId_status_idx" ON "Vehicle"("hubId", "status");
CREATE UNIQUE INDEX "ParkingBay_hubId_id_key" ON "ParkingBay"("hubId", "id");
CREATE UNIQUE INDEX "ParkingBay_hubId_code_key" ON "ParkingBay"("hubId", "code");
CREATE UNIQUE INDEX "Charger_hubId_code_key" ON "Charger"("hubId", "code");
CREATE INDEX "Charger_hubId_parkingBayId_idx" ON "Charger"("hubId", "parkingBayId");
