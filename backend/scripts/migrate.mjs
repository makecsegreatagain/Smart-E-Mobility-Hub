import { spawnSync } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const schemaPath = fileURLToPath(new URL("../../database/prisma/schema.prisma", import.meta.url));
const schemaDirectory = dirname(schemaPath);
const databaseUrl = process.env.DATABASE_URL ?? `file:${resolve(schemaDirectory, "dev.db")}`;
const localFilePath = /^file:(?!:memory:|\/\/)([^?]+)/.exec(databaseUrl)?.[1];

// Bootstrap a new SQLite file without truncating an existing database.
if (localFilePath) {
  closeSync(openSync(resolve(schemaDirectory, localFilePath), "a"));
}

const result = spawnSync(process.execPath, [
  require.resolve("prisma/build/index.js"), "migrate", "deploy", "--schema", schemaPath,
], {
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: "inherit",
});

if (result.error) {
  throw result.error;
}
process.exitCode = result.status ?? 1;
