import { PrismaClient } from "@prisma/client";
import { createApp } from "./app.js";
import { databaseUrl, port } from "./config.js";

const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
const server = createApp(prisma).listen(port, "127.0.0.1", () => {
  console.log(`Smart E-Mobility API: http://127.0.0.1:${port}`);
});

function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
