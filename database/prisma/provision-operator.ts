import { Prisma, PrismaClient } from "@prisma/client";
import { databaseUrl } from "../../backend/src/config.js";
import { hashPassword } from "../../backend/src/domain/password.js";
import { parseRegistration } from "../../backend/src/http/account-validation.js";
import { HttpError } from "../../backend/src/http/errors.js";

async function provisionOperator() {
  const email = process.env.OPERATOR_EMAIL;
  const displayName = process.env.OPERATOR_DISPLAY_NAME;
  const password = process.env.OPERATOR_PASSWORD;
  delete process.env.OPERATOR_PASSWORD;

  if (email === undefined || displayName === undefined || password === undefined) {
    throw new HttpError(400, "INVALID_OPERATOR_INPUT", "Cần truyền OPERATOR_EMAIL, OPERATOR_DISPLAY_NAME và OPERATOR_PASSWORD.");
  }

  const credentials = parseRegistration({ email, displayName, password });
  const passwordHash = await hashPassword(credentials.password);
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

  try {
    const existing = await prisma.user.updateMany({
      where: { email: credentials.email, role: "OPERATOR", passwordHash: null },
      data: { displayName: credentials.displayName, passwordHash },
    });

    if (existing.count === 0) {
      await prisma.user.create({
        data: { email: credentials.email, displayName: credentials.displayName, passwordHash, role: "OPERATOR" },
        select: { id: true },
      });
    }

    console.log("Đã cấp tài khoản Operator.");
  } finally {
    await prisma.$disconnect();
  }
}

provisionOperator().catch((error: unknown) => {
  if (error instanceof HttpError) {
    console.error(error.message);
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    console.error("Email đã được sử dụng hoặc tài khoản Operator đã có mật khẩu.");
  } else {
    console.error("Không thể cấp tài khoản Operator. Kiểm tra kết nối cơ sở dữ liệu và migration.");
  }
  process.exitCode = 1;
});
