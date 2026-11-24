import type { Prisma, PrismaClient } from "@prisma/client";

const accountFields = { id: true, email: true, displayName: true, role: true } satisfies Prisma.UserSelect;

export type Account = Prisma.UserGetPayload<{ select: typeof accountFields }>;

export function createAccountRepository(prisma: PrismaClient) {
  return {
    createUser(fields: { email: string; displayName: string; passwordHash: string }) {
      return prisma.user.create({ data: { ...fields, role: "USER" }, select: accountFields });
    },
    findCredentials(email: string) {
      return prisma.user.findUnique({ where: { email }, select: { ...accountFields, passwordHash: true } });
    },
    async rotateSession(data: { tokenHash: string; userId: string; expiresAt: Date }, previousHash: string | undefined, now: Date) {
      await prisma.$transaction([
        prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lte: now } }, ...(previousHash ? [{ tokenHash: previousHash }] : [])] } }),
        prisma.session.create({ data, select: { id: true } }),
      ]);
    },
    async findSessionAccount(tokenHash: string, now: Date) {
      const session = await prisma.session.findUnique({
        where: { tokenHash, expiresAt: { gt: now } },
        select: { user: { select: accountFields } },
      });
      return session?.user ?? null;
    },
    async deleteSession(tokenHash: string) {
      await prisma.session.deleteMany({ where: { tokenHash } });
    },
    updateProfile(id: string, displayName: string) {
      return prisma.user.update({ where: { id }, data: { displayName }, select: accountFields });
    },
  };
}

export type AccountRepository = ReturnType<typeof createAccountRepository>;
