import type { TariffService as Service } from "@prisma/client";
import { tariffCode } from "../domain/tariff.js";
import { HttpError } from "../http/errors.js";
import type { TariffRepository, TariffVersionRecord } from "../repositories/tariff-repository.js";

interface NewTariff {
  service: Service;
  amountVnd: number;
  expectedVersion: number;
  effectiveAt?: Date;
}

function tariffView(tariff: TariffVersionRecord) {
  return { ...tariff, tariffCode: tariffCode(tariff.service, tariff.version) };
}

export function createTariffService(repository: TariffRepository) {
  return {
    list(service: Service) {
      return repository.read(async (database) => {
        const asOf = new Date();
        const current = await database.findApplicable(service, asOf);
        const versions = await database.list(service);
        return { asOf, service, current: current && tariffView(current), versions: versions.map(tariffView) };
      });
    },
    current(service: Service) {
      return repository.read(async (database) => {
        const current = await database.findApplicable(service, new Date());
        if (!current) throw new HttpError(404, "TARIFF_NOT_FOUND", "Dịch vụ chưa có biểu giá đang hiệu lực.");
        return tariffView(current);
      });
    },
    create(operatorId: string, { service, amountVnd, expectedVersion, effectiveAt }: NewTariff) {
      return repository.write(operatorId, async (database) => {
        const now = new Date();
        const latestVersion = (await database.findLatest(service))?.version ?? 0;
        if (expectedVersion !== latestVersion) {
          throw new HttpError(409, "TARIFF_VERSION_CONFLICT", "Danh sách phiên bản đã thay đổi. Tải lại trước khi lưu biểu giá.");
        }
        const startsAt = effectiveAt ?? now;
        if (startsAt < now) {
          throw new HttpError(400, "INVALID_TARIFF_EFFECTIVE_TIME", "Chọn hiệu lực ngay hoặc thời điểm hiệu lực trong tương lai.");
        }
        if (await database.findEffectiveTime(service, startsAt)) {
          throw new HttpError(409, "TARIFF_EFFECTIVE_TIME_CONFLICT", "Dịch vụ đã có phiên bản tại thời điểm hiệu lực này.");
        }
        return tariffView(await database.insert({
          service,
          amountVnd,
          version: latestVersion + 1,
          effectiveAt: startsAt,
          createdById: operatorId,
        }));
      });
    },
  };
}

export type TariffManagementService = ReturnType<typeof createTariffService>;
