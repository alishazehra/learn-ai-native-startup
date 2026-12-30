import { describe, expect, it, afterAll } from "vitest";
import { neon } from "@neondatabase/serverless";
import { NativeNeonDsorAdapter } from "../../src/dsor/native-neon-adapter";
import { postEntriesDoor } from "../../src/dsor/door";

async function readEnv(): Promise<Record<string, string | undefined>> {
  const p = (globalThis as any).process?.env ?? {};
  try {
    const ct = await import("cloudflare:test");
    return { ...p, ...((ct as any).env ?? {}) };
  } catch {
    return p;
  }
}

const e = await readEnv();
const dbUrl = e.DATABASE_URL;
const ownerUrl = e.DATABASE_URL_OWNER || dbUrl;
const nativeFlag = e.NATIVE_CONTRACT;
const enabled = Boolean(dbUrl) && nativeFlag === "1";
const testCompany = "company-contract-native-test";

describe("DSOR contract (native-neon adapter, dev only)", () => {
  const sql = enabled ? neon(dbUrl as string) : (null as any);
  const ownerSql = enabled ? neon(ownerUrl as string) : (null as any);
  const adapter = enabled ? new NativeNeonDsorAdapter(sql) : (null as any);
  const deps = enabled ? {
    port: adapter,
    now: () => "2026-12-29T00:00:00.000Z",
    id: () => `native-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    verifyCallerToken: async (token: string) => token === `token:${testCompany}:u1:owner` ? ({ companyId: testCompany, userId: "u1", role: "owner" as const, tokenId: token }) : null,
  } : null;

  afterAll(async () => {
    if (!enabled) return;
    // cleanup uses owner (migrations/maintenance) because app role is append-only for audit tables
    const c = ownerSql;
    for (const table of ["idempotency","intents","decisions","approvals","entries","transactions","messages","conversations","evidence","memberships","users"]) {
      await c.query(`DELETE FROM ${table} WHERE company_id = $1`, [testCompany]);
    }
    await c.query(`DELETE FROM companies WHERE id = $1`, [testCompany]);
  });

  (enabled ? it : it.skip)("native: seed test company (marked test) and run contract behavior", async () => {
    await sql.transaction((tx: any) => [
      tx`SELECT set_config('app.company_id', ${testCompany}, true)`,
      tx`INSERT INTO companies (id,name) VALUES (${testCompany}, ${"CONTRACT TEST COMPANY (delete/ignore)"}) ON CONFLICT (id) DO NOTHING`,
    ]);
    const res = await postEntriesDoor(deps as any, { callerToken: `token:${testCompany}:u1:owner`, entryIds: ["e-native-1"], amount: "100.00", idempotencyKey: "k-native-1" });
    expect(res.ok).toBe(true);
    const rows = await sql.transaction((tx: any) => [
      tx`SELECT set_config('app.company_id', ${testCompany}, true)`,
      tx`SELECT * FROM decisions WHERE company_id=${testCompany}`,
    ]);
    expect((rows[1] as any[]).length).toBeGreaterThan(0);
  });

  (enabled ? it : it.skip)("native: idempotency same key does not duplicate intent", async () => {
    const first = await postEntriesDoor(deps as any, { callerToken: `token:${testCompany}:u1:owner`, entryIds: ["e-native-2"], amount: "50.00", idempotencyKey: "k-native-dup" });
    const second = await postEntriesDoor(deps as any, { callerToken: `token:${testCompany}:u1:owner`, entryIds: ["e-native-2"], amount: "50.00", idempotencyKey: "k-native-dup" });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    const rows = await sql.transaction((tx: any) => [
      tx`SELECT set_config('app.company_id', ${testCompany}, true)`,
      tx`SELECT * FROM intents WHERE company_id=${testCompany} AND idempotency_key=${"k-native-dup"}`,
    ]);
    expect((rows[1] as any[]).length).toBe(1);
  });

  (enabled ? it : it.skip)("native: cross-tenant isolation (same idempotency key does not collide across companies)", async () => {
    const other = testCompany + "-b";
    // create both companies (RLS requires app.company_id=context)
    for (const c of [testCompany, other]) {
      await sql.transaction((tx: any) => [
        tx`SELECT set_config('app.company_id', ${c}, true)`,
        tx`INSERT INTO companies (id,name) VALUES (${c}, ${"CONTRACT TEST COMPANY B"}) ON CONFLICT (id) DO NOTHING`,
      ]);
    }
    const a = await postEntriesDoor({ ...deps, port: adapter, verifyCallerToken: async (token: string) => token === `token:${testCompany}:u1:owner` ? ({ companyId: testCompany, userId: "u1", role: "owner" as const, tokenId: token }) : null } as any, { callerToken: `token:${testCompany}:u1:owner`, entryIds: ["e1"], amount: "100.00", idempotencyKey: "shared-key" });
    const b = await postEntriesDoor({ ...deps, port: adapter, verifyCallerToken: async (token: string) => token === `token:${other}:u1:owner` ? ({ companyId: other, userId: "u1", role: "owner" as const, tokenId: token }) : null } as any, { callerToken: `token:${other}:u1:owner`, entryIds: ["e1"], amount: "100.00", idempotencyKey: "shared-key" });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const aRows = await sql.transaction((tx: any) => [tx`SELECT set_config('app.company_id', ${testCompany}, true)`, tx`SELECT id FROM intents WHERE company_id=${testCompany} AND idempotency_key=${"shared-key"}`]);
    const bRows = await sql.transaction((tx: any) => [tx`SELECT set_config('app.company_id', ${other}, true)`, tx`SELECT id FROM intents WHERE company_id=${other} AND idempotency_key=${"shared-key"}`]);
    expect((aRows[1] as any[]).length).toBe(1);
    expect((bRows[1] as any[]).length).toBe(1);
    // cleanup other company (owner bypassrls / direct delete)
    for (const table of ["idempotency","intents","decisions","approvals","entries","transactions","messages","conversations","evidence","memberships","users"]) {
      await ownerSql.query(`DELETE FROM ${table} WHERE company_id = $1`, [other]);
    }
    await ownerSql.query(`DELETE FROM companies WHERE id = $1`, [other]);
  }, 30000);

  it("native contract skipped when DATABASE_URL missing or NATIVE_CONTRACT!=1 (clear reason)", () => {
    if (!enabled) {
      expect(enabled).toBe(false); // skipped: set DATABASE_URL and NATIVE_CONTRACT=1 to run against dev only
      return;
    }
    expect(enabled).toBe(true);
  });
});
