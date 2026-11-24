import { TariffService } from "@prisma/client";

export const tariffServices = Object.values(TariffService);
export const maxTariffAmountVnd = 2_147_483_647;

export interface TariffPrice {
  amountVnd: number;
  tariffCode: string;
}

export interface VersionedTariffPrice extends TariffPrice {
  tariffVersionId: string;
}

export const tariffPriceFields = { id: true, service: true, version: true, amountVnd: true } as const;

export function priceOfTariff({ id, service, version, amountVnd }: {
  id: string; service: TariffService; version: number; amountVnd: number;
}): VersionedTariffPrice {
  return { tariffVersionId: id, amountVnd, tariffCode: tariffCode(service, version) };
}

export function isTariffAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maxTariffAmountVnd;
}

export function tariffCode(service: TariffService, version: number) {
  return `DEMO_${service}_V${version}`;
}
