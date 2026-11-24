import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const saltLength = 16;
const keyLength = 32;
const dummySalt = randomBytes(saltLength);
const dummyKey = randomBytes(keyLength);

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const key = await derive(password, salt);
  return `scrypt$v1$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, hash: string | null): Promise<boolean> {
  const [algorithm, version, encodedSalt, encodedKey, extra] = hash?.split("$") ?? [];
  const validHash = algorithm === "scrypt" && version === "v1" && extra === undefined
    && /^[A-Za-z0-9_-]{22}$/.test(encodedSalt) && /^[A-Za-z0-9_-]{43}$/.test(encodedKey);
  const salt = validHash ? Buffer.from(encodedSalt, "base64url") : dummySalt;
  const expected = validHash ? Buffer.from(encodedKey, "base64url") : dummyKey;

  // Absent and legacy accounts still do the password derivation at login.
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected) && validHash;
}
