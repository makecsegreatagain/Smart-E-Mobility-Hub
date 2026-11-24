ALTER TABLE "Booking" ADD COLUMN "acceptedTariffVersionId" TEXT
    REFERENCES "TariffVersion" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Booking_acceptedTariffVersionId_idx" ON "Booking"("acceptedTariffVersionId");
