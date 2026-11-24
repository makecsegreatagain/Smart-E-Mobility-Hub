BEGIN;

ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;

CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- Keep the existing table and enforce normalized email uniqueness for SQLite writes.
CREATE UNIQUE INDEX "User_normalized_email_key" ON "User"(lower(trim("email")));

CREATE TRIGGER "User_role_insert_check"
BEFORE INSERT ON "User"
FOR EACH ROW WHEN NEW."role" NOT IN ('USER', 'OPERATOR')
BEGIN
    SELECT RAISE(ABORT, 'Invalid user role');
END;

CREATE TRIGGER "User_role_update_check"
BEFORE UPDATE OF "role" ON "User"
FOR EACH ROW WHEN NEW."role" NOT IN ('USER', 'OPERATOR')
BEGIN
    SELECT RAISE(ABORT, 'Invalid user role');
END;

COMMIT;
