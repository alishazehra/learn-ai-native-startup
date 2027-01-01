import type { TenantContext } from "../dsor/types";

// Single source of truth for close/workflow caller tokens.
// Format: token:<companyId>:<userId>:<role>
export function formatCallerToken(input: { companyId: string; userId: string; role: "owner" | "accountant" | "reviewer" }): string {
  return `token:${input.companyId}:${input.userId}:${input.role}`;
}

export function verifyCallerToken(token: string): TenantContext | null {
  const m = token.match(/^token:([^:]+):([^:]+):([^:]+)$/);
  if (!m) return null;
  const companyId = m[1]!;
  const userId = m[2]!;
  const role = m[3] as TenantContext["role"];
  if (!["owner", "accountant", "reviewer"].includes(role)) return null;
  return { companyId, userId, role, tokenId: token };
}
