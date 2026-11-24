BEGIN;

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "referenceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "href" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_topic_check" CHECK ("topic" IN ('BOOKING', 'PARKING', 'CHARGING', 'PAYMENT', 'INCIDENT')),
    CONSTRAINT "Notification_href_check" CHECK (substr("href", 1, 6) = '/user/'),
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Incident" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reporterId" TEXT NOT NULL,
    "resourceKind" TEXT NOT NULL,
    "vehicleId" TEXT,
    "hubId" TEXT,
    "parkingBayId" TEXT,
    "chargerId" TEXT,
    "bookingId" TEXT,
    "reservationId" TEXT,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "category" TEXT,
    "resolution" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Incident_resource_check" CHECK (
        ("vehicleId" IS NOT NULL) + ("hubId" IS NOT NULL) + ("parkingBayId" IS NOT NULL)
        + ("chargerId" IS NOT NULL) + ("bookingId" IS NOT NULL) + ("reservationId" IS NOT NULL) = 1
        AND CASE "resourceKind"
            WHEN 'VEHICLE' THEN "vehicleId" IS NOT NULL
            WHEN 'HUB' THEN "hubId" IS NOT NULL
            WHEN 'PARKING_BAY' THEN "parkingBayId" IS NOT NULL
            WHEN 'CHARGER' THEN "chargerId" IS NOT NULL
            WHEN 'BOOKING' THEN "bookingId" IS NOT NULL
            WHEN 'RESERVATION' THEN "reservationId" IS NOT NULL
            ELSE 0
        END
    ),
    CONSTRAINT "Incident_status_check" CHECK (
        ("status" IN ('OPEN', 'IN_PROGRESS') AND "resolution" IS NULL)
        OR ("status" = 'RESOLVED' AND "resolution" IS NOT NULL AND length(trim("resolution")) > 0)
    ),
    CONSTRAINT "Incident_category_check" CHECK ("category" IN ('EQUIPMENT', 'AVAILABILITY', 'SERVICE', 'OTHER')),
    CONSTRAINT "Incident_version_check" CHECK ("version" >= 1),
    CONSTRAINT "Incident_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_parkingBayId_fkey" FOREIGN KEY ("parkingBayId") REFERENCES "ParkingBay" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_chargerId_fkey" FOREIGN KEY ("chargerId") REFERENCES "Charger" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Incident_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "FacilityReservation" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "IncidentUpdate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "incidentId" TEXT NOT NULL,
    "operatorId" TEXT,
    "status" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "category" TEXT,
    "note" TEXT,
    "resolution" TEXT,
    "idempotencyKey" TEXT,
    "requestFingerprint" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IncidentUpdate_actor_check" CHECK (
        ("version" = 1 AND "status" = 'OPEN' AND "operatorId" IS NULL
            AND "idempotencyKey" IS NULL AND "requestFingerprint" IS NULL)
        OR ("version" > 1 AND "operatorId" IS NOT NULL
            AND "idempotencyKey" IS NOT NULL AND "requestFingerprint" IS NOT NULL)
    ),
    CONSTRAINT "IncidentUpdate_status_check" CHECK (
        ("status" IN ('OPEN', 'IN_PROGRESS') AND "resolution" IS NULL)
        OR ("status" = 'RESOLVED' AND "resolution" IS NOT NULL AND length(trim("resolution")) > 0)
    ),
    CONSTRAINT "IncidentUpdate_category_check" CHECK ("category" IN ('EQUIPMENT', 'AVAILABILITY', 'SERVICE', 'OTHER')),
    CONSTRAINT "IncidentUpdate_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "IncidentUpdate_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

CREATE INDEX "Notification_userId_topic_createdAt_idx" ON "Notification"("userId", "topic", "createdAt");

CREATE UNIQUE INDEX "Notification_userId_eventKey_key" ON "Notification"("userId", "eventKey");

CREATE INDEX "Incident_reporterId_createdAt_idx" ON "Incident"("reporterId", "createdAt");

CREATE INDEX "Incident_createdAt_idx" ON "Incident"("createdAt");

CREATE INDEX "Incident_status_createdAt_idx" ON "Incident"("status", "createdAt");

CREATE INDEX "Incident_resourceKind_createdAt_idx" ON "Incident"("resourceKind", "createdAt");

CREATE INDEX "Incident_category_createdAt_idx" ON "Incident"("category", "createdAt");

CREATE UNIQUE INDEX "Incident_reporterId_idempotencyKey_key" ON "Incident"("reporterId", "idempotencyKey");

CREATE UNIQUE INDEX "IncidentUpdate_incidentId_operatorId_idempotencyKey_key" ON "IncidentUpdate"("incidentId", "operatorId", "idempotencyKey");

CREATE UNIQUE INDEX "IncidentUpdate_incidentId_version_key" ON "IncidentUpdate"("incidentId", "version");

COMMIT;
