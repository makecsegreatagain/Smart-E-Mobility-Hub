import type { VehicleStatus, VehicleType } from "@prisma/client";

export interface VehicleFilters {
  hub?: string;
  type?: VehicleType;
  minBattery?: number;
  status?: VehicleStatus;
}
