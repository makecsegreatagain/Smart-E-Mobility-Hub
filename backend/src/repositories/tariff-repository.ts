import type { Prisma, PrismaClient, TariffService } from "@prisma/client";
import { withSqliteWriter } from "./sqlite-writer.js";

const tariffFields = {
  id: true,
  service: true,
  version: true,
  amountVnd: true,
  effectiveAt: true,
  createdAt: true,
} satisfies Prisma.TariffVersionSelect;

export type TariffVersionRecord = Prisma.TariffVersionGetPayload<{ select: typeof tariffFields }>;

export function findApplicableTariff(database: Prisma.TransactionClient, service: TariffService, at: Date) {
  return database.tariffVersion.findFirst({
    where: { service, effectiveAt: { lte: at } },
    orderBy: { effectiveAt: "desc" },
    select: tariffFields,
  });
}

function tariffQueries(database: Prisma.TransactionClient) {
  return {
    findApplicable: (service: TariffService, at: Date) => findApplicableTariff(database, service, at),
    list(service: TariffService) {
      return database.tariffVersion.findMany({
        where: { service },
        orderBy: { version: "desc" },
        select: tariffFields,
      });
    },
    findLatest(service: TariffService) {
      return database.tariffVersion.findFirst({
        where: { service },
        orderBy: { version: "desc" },
        select: { version: true },
      });
    },
    findEffectiveTime(service: TariffService, effectiveAt: Date) {
      return database.tariffVersion.findUnique({
        where: { service_effectiveAt: { service, effectiveAt } },
        select: { id: true },
      });
    },
    insert(input: Prisma.TariffVersionUncheckedCreateInput) {
      return database.tariffVersion.create({ data: input, select: tariffFields });
    },
  };
}

type TariffQueries = ReturnType<typeof tariffQueries>;

export function createTariffRepository(prisma: PrismaClient) {
  return {
    read<T>(work: (database: TariffQueries) => Promise<T>) {
      return prisma.$transaction((database) => work(tariffQueries(database)));
    },
    write<T>(operatorId: string, work: (database: TariffQueries) => Promise<T>) {
      return withSqliteWriter(
        prisma,
        (database) => database.$executeRaw`UPDATE "User" SET "role" = "role" WHERE "id" = ${operatorId}`,
        (database) => work(tariffQueries(database)),
      );
    },
  };
}

export type TariffRepository = ReturnType<typeof createTariffRepository>;
