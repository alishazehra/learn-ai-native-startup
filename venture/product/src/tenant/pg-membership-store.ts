import type { Membership, MembershipStore } from "./types";

// Neon/PG-backed membership source (Better Auth `member` table is source of role).
// Re-checked on every request (never trust session claim alone).
export class PgMembershipStore implements MembershipStore {
  constructor(private readonly sql: (text: string, params?: any[]) => Promise<{ rows: any[] }>) {}

  async getMembership(userId: string, companyId: string): Promise<Membership | null> {
    const r = await this.sql(
      `select "userId" as user_id, "organizationId" as company_id, "role"
       from "member"
       where "userId" = $1 and "organizationId" = $2
       limit 1`,
      [userId, companyId],
    );
    const row = r.rows[0];
    if (!row) return null;
    const role = row.role as Membership["role"];
    if (role !== "owner" && role !== "reviewer" && role !== "viewer") return null;
    return { userId: String(row.user_id), companyId: String(row.company_id), role, active: true };
  }
}

// Sets tenant context for RLS on a transaction/connection (Neon/Postgres).
// Company comes from resolved tenant (session+membership), never from request body.
export async function setTenantContext(
  sql: (text: string, params?: any[]) => Promise<unknown>,
  companyId: string,
) {
  await sql(`select set_config('app.company_id', $1, true)`, [companyId]);
}
