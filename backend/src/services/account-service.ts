import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { hashPassword, verifyPassword } from "../domain/password.js";
import { HttpError } from "../http/errors.js";
import type { AccountRepository } from "../repositories/account-repository.js";

export const sessionDuration = 8 * 60 * 60 * 1000;

function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createAccountService(repository: AccountRepository) {
  return {
    async register({ password, ...profile }: { email: string; displayName: string; password: string }) {
      const passwordHash = await hashPassword(password);
      try {
        return await repository.createUser({ ...profile, passwordHash });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new HttpError(409, "EMAIL_ALREADY_EXISTS", "Email này đã được đăng ký.");
        }
        throw error;
      }
    },
    async login(email: string, password: string, previousToken?: string) {
      const credentials = await repository.findCredentials(email);
      const valid = await verifyPassword(password, credentials?.passwordHash ?? null);
      if (!valid || !credentials) {
        throw new HttpError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
      }

      const { id, email: accountEmail, displayName, role } = credentials;
      const token = randomBytes(32).toString("base64url");
      const now = new Date();
      const expiresAt = new Date(now.getTime() + sessionDuration);
      await repository.rotateSession({ tokenHash: digest(token), userId: id, expiresAt }, previousToken ? digest(previousToken) : undefined, now);
      return { token, expiresAt, account: { id, email: accountEmail, displayName, role } };
    },
    findSessionAccount(token: string) {
      return repository.findSessionAccount(digest(token), new Date());
    },
    async logout(token?: string) {
      if (token) await repository.deleteSession(digest(token));
    },
    updateProfile: repository.updateProfile,
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
