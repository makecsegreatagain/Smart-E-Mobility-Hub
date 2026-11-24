import { fileURLToPath } from "node:url";

const localDatabasePath = fileURLToPath(new URL("../../database/prisma/dev.db", import.meta.url));

export const databaseUrl = process.env.DATABASE_URL ?? `file:${localDatabasePath}`;
export const port = Number(process.env.PORT ?? 3000);
