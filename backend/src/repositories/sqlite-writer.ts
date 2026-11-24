import { Prisma, type PrismaClient } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { HttpError } from "../http/errors.js";

function canRetryWrite(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (["P1008", "P2024", "P2028", "P2034"].includes(error.code)) return true;
  return error.code === "P2010" && /^(5|6|261|262|517)$/.test(String(error.meta?.code ?? ""));
}

export async function withSqliteWriter<T>(
  prisma: PrismaClient,
  lock: (database: Prisma.TransactionClient) => Promise<unknown>,
  work: (database: Prisma.TransactionClient) => Promise<T>,
  busyError = new HttpError(503, "RESOURCE_BUSY", "Hệ thống đang xử lý một yêu cầu khác. Vui lòng thử lại."),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(async (database) => {
        // Acquire the SQLite writer before reading any capacity or schedule snapshot.
        await lock(database);
        return work(database);
      });
    } catch (error) {
      if (!canRetryWrite(error)) throw error;
      if (attempt === 2) throw busyError;
      await delay(20 * (attempt + 1));
    }
  }
}
