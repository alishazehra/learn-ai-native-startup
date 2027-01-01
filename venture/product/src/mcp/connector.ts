import { z } from "zod";
import { toolDefs, promptDef } from "./contracts";
import { executeToolCall, readResource as readLedgerResource, renderPrompt, type CallerIdentity, type ToolCallLog } from "./execute";
import { makeMcpState, type McpState } from "./ledger-data";
import { createAuth } from "../auth/auth";
import { authSessionFromBetterAuth } from "../tenant/better-auth-session";
import { PgMembershipStore, setTenantContext } from "../tenant/pg-membership-store";
import type { AuthSession, MembershipStore } from "../tenant/types";
import { setConfirmationSealSecret } from "./close-confirmation";

// Stateless MCP handler created once at module level when first needed.
// Lazy import keeps vitest (workers pool) from failing on optional MCP peer deps.

export type McpEnv = {
  DATABASE_URL?: string;
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  MCP_LOCAL_DEV_PROOF?: string; // "1" enables local proof tokens (NEVER in production)
  MCP_RESOURCE?: string;
  CONFIRMATION_SEAL_SECRET?: string;
};

type Db = { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };

function jsonText(obj: unknown) { return JSON.stringify(obj); }

// Minimal in-memory state for local proof when no DB is configured (no real data).
const localState = makeMcpState();
export const mcpLogs: ToolCallLog[] = [];

function localMembershipStore(): MembershipStore {
  const memberships = [
    { userId: "user-a-owner", companyId: "company-a", role: "owner" as const, active: true },
    { userId: "user-a-viewer", companyId: "company-a", role: "viewer" as const, active: true },
    { userId: "user-a-reviewer", companyId: "company-a", role: "reviewer" as const, active: true },
    { userId: "user-b-owner", companyId: "company-b", role: "owner" as const, active: true },
  ];
  return { getMembership(userId: string, companyId: string) { return memberships.find((m) => m.userId === userId && m.companyId === companyId) ?? null; } };
}

function localSessionFromToken(token: string | undefined): AuthSession | null {
  // Local proof tokens only (made-up). Never real secrets.
  const map: Record<string, AuthSession> = {
    "local-owner-a": { userId: "user-a-owner", activeOrganizationId: "company-a" },
    "local-viewer-a": { userId: "user-a-viewer", activeOrganizationId: "company-a" },
    "local-reviewer-a": { userId: "user-a-reviewer", activeOrganizationId: "company-a" },
    "local-owner-b": { userId: "user-b-owner", activeOrganizationId: "company-b" },
  };
  if (!token) return null;
  if (map[token]) return map[token];
  return null;
}

function getBearer(req?: Request): string | undefined {
  const h = req?.headers?.get("authorization") || req?.headers?.get("Authorization");
  if (!h) return undefined;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m?.[1]?.trim();
}

async function resolveIdentity(env: McpEnv, req?: Request): Promise<CallerIdentity> {
  const token = getBearer(req);
  if (token === "expired-token" || token === "expired") return { kind: "expired_token" };
  if (!token && !req?.headers?.get("cookie")) return { kind: "missing_token" };

  // Local deterministic proof path ONLY when explicitly enabled for local dev.
  // Production mode refuses these tokens.
  const localProofEnabled = env.MCP_LOCAL_DEV_PROOF === "1" || env.MCP_LOCAL_DEV_PROOF === "true";
  if (token && token.startsWith("local-")) {
    console.log(`[mcp-auth] localProofEnabled=${localProofEnabled}`);
    if (!localProofEnabled) return { kind: "expired_token" };
    const session = localSessionFromToken(token);
    if (!session) return { kind: "expired_token" };
    return { kind: "session", session, memberships: localMembershipStore() };
  }

  // Real Better Auth session path (cookie or session token in header)
  if (env.DATABASE_URL && env.BETTER_AUTH_SECRET) {
    const authOpts: { baseURL?: string; secret?: string; trustedOrigins?: string[] } = {
      secret: env.BETTER_AUTH_SECRET,
      trustedOrigins: (env.BETTER_AUTH_TRUSTED_ORIGINS || env.BETTER_AUTH_URL || "").split(",").map((s) => s.trim()).filter(Boolean),
    };
    if (env.BETTER_AUTH_URL) authOpts.baseURL = env.BETTER_AUTH_URL;
    const auth = createAuth(env.DATABASE_URL, authOpts);
    const headers = new Headers(req?.headers);
    if (token && !headers.get("cookie")) {
      // allow bearer session token for inspector/local proof by forwarding as better-auth session cookie name is not assumed;
      // fallback: treat as missing unless Better Auth resolves it.
      headers.set("x-session-token", token);
    }
    const session = await auth.api.getSession({ headers }).catch(() => null);
    const authSession = authSessionFromBetterAuth(session);
    if (!authSession) return token ? { kind: "expired_token" } : { kind: "missing_token" };
    const pg = await import("pg");
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    const store = new PgMembershipStore(async (text, params = []) => pool.query(text, params));
    return { kind: "session", session: authSession, memberships: store };
  }

  return { kind: "missing_token" };
}

function mcpErrorResult(result: any) {
  return {
    content: result.content ?? [{ type: "text" as const, text: result.error?.message ?? "Error" }],
    structuredContent: result.structuredContent ?? { ok: false, error: result.error },
    isError: true,
  };
}
function mcpOkResult(result: any) {
  return {
    content: result.content ?? [{ type: "text" as const, text: "ok" }],
    structuredContent: result.structuredContent ?? {},
  };
}

async function buildMcpHandler(authContext: any) {
  const { createMcpHandler, getMcpAuthContext } = await import("agents/mcp/server");
  const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");

  function createServer() {
    const server = new McpServer({ name: "ledger-desk-mcp", version: "0.1.0" });
    const ctx = getMcpAuthContext() as any;
    const identity: CallerIdentity = ctx?.props?.identity ?? { kind: "missing_token" };
    const state: McpState = ctx?.props?.state ?? localState;
    const logs: ToolCallLog[] = ctx?.props?.logs ?? mcpLogs;
    const db = ctx?.props?.db;
    const dbSetTenantContext = ctx?.props?.setTenantContext;
    const workflow = ctx?.props?.workflow;
    const eventQueue = ctx?.props?.eventQueue;

    for (const def of toolDefs) {
      const isReviewScreen = def.name === "review_open_questions";
      (server as any).registerTool(
        def.name,
        {
          title: def.title,
          description: def.description,
          inputSchema: def.inputSchema,
          annotations: def.annotations,
          ...(isReviewScreen ? { _meta: { ui: { resourceUri: "ui://ledger-desk/review-open-questions.html" }, "ui/resourceUri": "ui://ledger-desk/review-open-questions.html" } } : {}),
        },
        async (args: any) => {
          const correlationId = `mcp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const r = await executeToolCall(state, identity, def.name, args, { correlationId, logs, db, setTenantContext: dbSetTenantContext, workflow, eventQueue });
          const out = r.ok ? mcpOkResult(r) : mcpErrorResult(r);
          if (isReviewScreen) (out as any)._meta = { ui: { resourceUri: "ui://ledger-desk/review-open-questions.html" }, "ui/resourceUri": "ui://ledger-desk/review-open-questions.html" };
          return out;
        },
      );
    }

    (server as any).registerResource(
      "chart-of-accounts",
      "ledger://company/chart-of-accounts",
      { title: "Chart of accounts", description: "Company chart of accounts (tenant-scoped).", mimeType: "application/json" },
      async (uri: URL) => {
        const r: any = await readLedgerResource(state, identity, uri.toString());
        return { contents: [{ uri: uri.toString(), mimeType: "application/json", text: jsonText(r.structuredContent ?? r) }] };
      },
    );

    for (const month of ["2026-10", "2026-11", "2026-12"]) {
      (server as any).registerResource(
        `month-report-${month}`,
        `ledger://company/month-report/${month}`,
        { title: `Month report ${month}`, description: "Company month report (tenant-scoped).", mimeType: "application/json" },
        async (uri: URL) => {
          const r: any = await readLedgerResource(state, identity, uri.toString());
          return { contents: [{ uri: uri.toString(), mimeType: "application/json", text: jsonText(r.structuredContent ?? r) }] };
        },
      );
    }

    // Step 22: MCP App screen resource (self-contained HTML bundle)
    (server as any).registerResource(
      "review-open-questions-screen",
      "ui://ledger-desk/review-open-questions.html",
      { title: "Review open questions screen", description: "MCP App screen for monthly close review (text fallback available).", mimeType: "text/html;profile=mcp-app" },
      async (uri: URL) => {
        const { REVIEW_SCREEN_HTML } = await import("../screens/review-screen-html");
        return { contents: [{ uri: uri.toString(), mimeType: "text/html;profile=mcp-app", text: REVIEW_SCREEN_HTML, _meta: { ui: { prefersBorder: true } } }] };
      },
    );

    (server as any).registerPrompt(
      promptDef.name,
      { title: promptDef.name, description: promptDef.description, argsSchema: { month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() } },
      async ({ month }: { month?: string }) => renderPrompt(month),
    );

    return server;
  }

  // Per-request handler so authContext is request-scoped (stateless; no notification routing needed).
  return createMcpHandler(createServer as any, { route: "/mcp", authContext } as any);
}

async function handleMcpRequestWithIdentity(request: Request, env: McpEnv, ctx: any, identity: CallerIdentity, existing?: { pool: any; client: any }): Promise<Response> {
  const pg = (!existing && env.DATABASE_URL) ? await import("pg") : null;
  const pool = existing?.pool ?? (pg && env.DATABASE_URL ? new pg.Pool({ connectionString: env.DATABASE_URL }) : null);
  // Use a single client so set_config(app.company_id,...) and the query share the same connection.
  const client = existing?.client ?? (pool ? await pool.connect() : null);
  const db = client ? { query: (text: string, params: any[] = []) => client.query(text, params) } : undefined;
  const props = {
    identity,
    state: localState,
    logs: mcpLogs,
    db,
    // Session-level (is_local=false) because we use a dedicated client without an explicit tx.
    setTenantContext: client ? (async (sql: any, companyId: string) => { await sql("select set_config('app.company_id', $1, false)", [companyId]); }) : undefined,
    workflow: (env as any).MONTHLY_CLOSE_WORKFLOW,
    eventQueue: (env as any).CLOSE_EVENTS_QUEUE,
  };
  const handler: any = await buildMcpHandler({ props });
  try {
    const res = await handler(request, env, ctx);
    // Buffer response so we can release the DB client safely (SSE/stream safe).
    const body = await res.arrayBuffer();
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  } finally {
    try { (client as any)?.release?.(); } catch {}
    try { await (pool as any)?.end?.(); } catch {}
  }
}

function mcpMisconfigured(env: McpEnv): boolean {
  const localProofEnabled = env.MCP_LOCAL_DEV_PROOF === "1" || env.MCP_LOCAL_DEV_PROOF === "true";
  return (!env.DATABASE_URL || !env.BETTER_AUTH_SECRET) && !localProofEnabled;
}

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type,accept,mcp-protocol-version,mcp-session-id,last-event-id",
    "access-control-expose-headers": "WWW-Authenticate,mcp-session-id",
    "access-control-max-age": "86400",
  };
}

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders())) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export async function handleMcpRequest(request: Request, env: McpEnv, ctx: any): Promise<Response> {
  try {
    if (env.CONFIRMATION_SEAL_SECRET) setConfirmationSealSecret(env.CONFIRMATION_SEAL_SECRET);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (mcpMisconfigured(env)) {
      return withCors(Response.json({ error: "mcp_unavailable", message: "MCP server is not configured. Missing required server configuration." }, { status: 503 }));
    }

    const token = getBearer(request);
    const localProofEnabled = env.MCP_LOCAL_DEV_PROOF === "1" || env.MCP_LOCAL_DEV_PROOF === "true";

    // Local proof path only when explicitly enabled (never production).
    if (token && token.startsWith("local-")) {
      const identity = await resolveIdentity(env, request);
      return await handleMcpRequestWithIdentity(request, env, ctx, identity);
    }

    // OAuth/MCP auth path: return RFC9728 WWW-Authenticate challenge when unauthenticated.
    // Uses Better Auth MCP requireMcpAuth when available.
    if (env.DATABASE_URL && env.BETTER_AUTH_SECRET) {
      const dbUrl = env.DATABASE_URL;
      const { requireMcpAuth } = await import("@better-auth/mcp");
      const authOpts: { baseURL?: string; secret?: string; trustedOrigins?: string[]; mcpResource?: string } = {
        secret: env.BETTER_AUTH_SECRET,
        trustedOrigins: (env.BETTER_AUTH_TRUSTED_ORIGINS || env.BETTER_AUTH_URL || "").split(",").map((s) => s.trim()).filter(Boolean),
        mcpResource: env.MCP_RESOURCE || (env.BETTER_AUTH_URL ? `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/mcp` : "http://127.0.0.1:8799/mcp"),
      };
      if (env.BETTER_AUTH_URL) authOpts.baseURL = env.BETTER_AUTH_URL;
      const auth = createAuth(dbUrl, authOpts);
      const protectedHandler = requireMcpAuth(auth as any, async (req: Request, accessTokenClaims: any) => {
        // Token verified by requireMcpAuth. Resolve person + active company membership+role from DB (recheck).
        // Never trust company from token claims without membership confirmation.
        const userId = String(accessTokenClaims?.sub || accessTokenClaims?.userId || "");
        if (!userId) return handleMcpRequestWithIdentity(req, env, ctx, { kind: "missing_token" });

        // Do not trust company/tenant from token claims. Only use subject (person) then recheck membership in DB.
        const claimCompany = (accessTokenClaims as any)?.organizationId || (accessTokenClaims as any)?.org_id || (accessTokenClaims as any)?.companyId;
        // We ignore claimCompany for selection; membership DB is source of truth.

        const pg = await import("pg");
        const pool = new pg.Pool({ connectionString: dbUrl });
        const client = await pool.connect();
        const store = new PgMembershipStore(async (text, params = []) => client.query(text, params));
        try {
          const mem = await client.query(
            `select "userId" as user_id, "organizationId" as company_id, "role" from "member" where "userId" = $1 order by "createdAt" asc`,
            [userId],
          );
          const rows = (mem.rows || []).filter((r: any) => ["owner", "reviewer", "viewer"].includes(String(r.role)));
          if (rows.length === 0) {
            // No active membership (removed member / never a member) => refuse.
            return await handleMcpRequestWithIdentity(req, env, ctx, { kind: "session", session: null, memberships: store }, { pool, client });
          }
          if (rows.length > 1) {
            // Ambiguous (multiple companies) - cannot safely pick; refuse rather than guess.
            return await handleMcpRequestWithIdentity(req, env, ctx, { kind: "missing_token" }, { pool, client });
          }
          const row = rows[0];
          // Confirm the membership is still present/active via normal store lookup (recheck path).
          const confirmed = await store.getMembership(String(row.user_id), String(row.company_id));
          if (!confirmed || !confirmed.active) {
            return await handleMcpRequestWithIdentity(req, env, ctx, { kind: "session", session: null, memberships: store }, { pool, client });
          }
          const session = { userId: String(confirmed.userId), activeOrganizationId: String(confirmed.companyId) };
          // Sanity: if token carried a company claim and it conflicts, refuse.
          if (claimCompany && String(claimCompany) !== String(confirmed.companyId)) {
            return await handleMcpRequestWithIdentity(req, env, ctx, { kind: "missing_token" }, { pool, client });
          }
          return await handleMcpRequestWithIdentity(req, env, ctx, { kind: "session", session, memberships: store }, { pool, client });
        } catch (e) {
          try { (client as any)?.release?.(); } catch {}
          try { await (pool as any)?.end?.(); } catch {}
          throw e;
        }
      }, { resource: authOpts.mcpResource || "http://127.0.0.1:8799/mcp" });
      return await (protectedHandler as any)(request);
    }

    const identity = await resolveIdentity(env, request);
    return await handleMcpRequestWithIdentity(request, env, ctx, identity);
  } catch (e: any) {
    return Response.json({ error: "mcp_error", message: String(e?.message ?? e) }, { status: 500 });
  }
}

export async function resolveMcpIdentity(env: McpEnv, req?: Request) { return resolveIdentity(env, req); }