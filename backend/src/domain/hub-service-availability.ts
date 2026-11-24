import type { ServiceStatus } from "@prisma/client";

export function acceptsNewCommitment(status: ServiceStatus): boolean {
  return status === "AVAILABLE";
}

export function honorsExistingCommitment(status: ServiceStatus): boolean {
  return status !== "SUSPENDED";
}
