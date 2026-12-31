import { createAuth } from "../auth/auth";
import { authSessionFromBetterAuth } from "./better-auth-session";
import { can, resolveTenant } from "./context";
import { PgMembershipStore, setTenantContext } from "./pg-membership-store";

type Db = { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };

function json(body: unknown, status = 200) { return Response.json(body as any, { status }); }

function authFromEnv(env: any) {
  const trusted = String(env.BETTER_AUTH_TRUSTED_ORIGINS || env.BETTER_AUTH_URL || "http://127.0.0.1:8799")
    .split(",").map((s: string) => s.trim()).filter(Boolean);
  return createAuth(env.DATABASE_URL, {
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: trusted,
  });
}

export async function handleMountedTenantRoutes(req: Request, env: any): Promise<Response | null> {
  const url = new URL(req.url);
  const path = url.pathname;

  const localProofEnabled = env.MCP_LOCAL_DEV_PROOF === "1" || env.MCP_LOCAL_DEV_PROOF === "true";
  const missingCoreConfig = !env.DATABASE_URL || !env.BETTER_AUTH_SECRET;
  if (missingCoreConfig && !localProofEnabled && (path.startsWith("/.well-known/") || path.startsWith("/oauth2/") || path.startsWith("/api/auth"))) {
    return json({ error: "service_unavailable", message: "Auth/discovery is not configured. Missing required server configuration." }, 503);
  }

  const auth = authFromEnv(env);

  // Better Auth handler (+ MCP/OAuth discovery endpoints served by Better Auth plugins)
  if (path.startsWith("/api/auth") || path.startsWith("/.well-known/") || path.startsWith("/oauth2/")) {
    const res = await auth.handler(req);
    // Some MCP/OAuth clients probe root well-known paths; Better Auth serves issuer-path forms.
    if (res.status === 404 && (path === "/.well-known/oauth-authorization-server" || path === "/.well-known/openid-configuration")) {
      const suffix = path === "/.well-known/oauth-authorization-server" ? "/.well-known/oauth-authorization-server" : "/.well-known/openid-configuration";
      // Try issuer-path insertion form: /.well-known/<type>/api/auth
      const retry = await auth.handler(new Request(new URL(`${suffix}/api/auth${url.search}`, url.origin), req));
      if (retry.status !== 404) return retry;
      // Try issuer-prefixed form: /api/auth/.well-known/<type>
      return auth.handler(new Request(new URL(`/api/auth${suffix}${url.search}`, url.origin), req));
    }
    return res;
  }

  // Minimal sign-in page for OAuth authorize flow (no styling scope creep).
  if (path === "/sign-in" && req.method === "GET") {
    const oauthQuery = url.search.slice(1);
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Sign in</title></head>
<body>
  <h1>Sign in</h1>
  <p>Ledger Desk local sign-in (dev).</p>
  <form id="f">
    <label>Email <input id="email" type="email" required></label><br>
    <label>Password <input id="password" type="password" required></label><br>
    <button type="submit">Sign in</button>
  </form>
  <pre id="err" style="color:red"></pre>
  <script>
    const oauthQuery = ${JSON.stringify(oauthQuery)};
    document.getElementById('f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      const res = await fetch('/api/auth/sign-in/email', { method:'POST', headers:{'content-type':'application/json'}, credentials:'include', body: JSON.stringify({email,password}) });
      const data = await res.json().catch(()=> ({}));
      if (!res.ok) { document.getElementById('err').textContent = JSON.stringify(data); return; }
      // Resume OAuth authorize with original signed query params.
      const dest = '/api/auth/oauth2/authorize' + (oauthQuery ? ('?' + oauthQuery) : '');
      window.location.href = dest;
    });
  </script>
</body></html>`;
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }

  // Minimal consent page for OAuth provider flow.
  if (path === "/consent" && req.method === "GET") {
    const oauthQuery = url.search.slice(1);
    const clientId = url.searchParams.get("client_id") || "";
    const scope = url.searchParams.get("scope") || "";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Consent</title></head>
<body>
  <h1>Authorize application</h1>
  <p>Client: <code id="client"></code></p>
  <p>Requested scopes: <code id="scope"></code></p>
  <button id="allow">Allow</button>
  <button id="deny">Deny</button>
  <pre id="err" style="color:red"></pre>
  <script>
    const oauthQuery = ${JSON.stringify(oauthQuery)};
    const clientId = ${JSON.stringify(clientId)};
    const scope = ${JSON.stringify(scope)};
    document.getElementById('client').textContent = clientId;
    document.getElementById('scope').textContent = scope;
    async function submit(accept) {
      const res = await fetch('/api/auth/oauth2/consent', {
        method:'POST', headers:{'content-type':'application/json'}, credentials:'include',
        body: JSON.stringify({ accept, oauth_query: oauthQuery })
      });
      const data = await res.json().catch(()=> ({}));
      if (!res.ok) { document.getElementById('err').textContent = JSON.stringify(data); return; }
      if (data.url) { window.location.href = data.url; return; }
      if (data.redirect && data.uri) { window.location.href = data.uri; return; }
      document.getElementById('err').textContent = JSON.stringify(data);
    }
    document.getElementById('allow').onclick = () => submit(true);
    document.getElementById('deny').onclick = () => submit(false);
  </script>
</body></html>`;
    return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }

  if (!path.startsWith("/api/v1/") && !path.startsWith("/approvals/")) return null;

  const session = await auth.api.getSession({ headers: req.headers });
  const authSession = authSessionFromBetterAuth(session);

  // dynamic import pg for node_compat
  const pg = await import("pg");
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
  const db: Db = pool;
  const store = new PgMembershipStore(async (text, params = []) => pool.query(text, params));

  const rawBody = req.method === "GET" || req.method === "HEAD" ? "" : await req.clone().text().catch(() => "");
  let body: any = {};
  if (rawBody) { try { body = JSON.parse(rawBody); } catch { body = {}; } }
  const headerCompany = req.headers.get("x-company-id");
  const queryCompany = url.searchParams.get("companyId") || url.searchParams.get("company_id");
  const pathCompany = path.match(/\/company\/([^/]+)/)?.[1] ?? null;

  try {
    // Approval link route (named reviewer, signed in, right company, rechecked at action time)
    if (path.startsWith("/approvals/") && req.method === "POST") {
      const linkId = path.split("/")[2] || "";
      return await withTx(pool, async (client) => {
        const resolved = await resolveTenant({ session: authSession, memberships: store, requestText: rawBody });
        if (!resolved.ok) return json({ error: "refused", reason: resolved.reason }, resolved.status);
        await setTenantContext((t, p) => client.query(t, p), resolved.tenant.companyId);
        const linkRes = await client.query("select id, company_id, action_id, reviewer_user_id, used from tenant_approval_links where id=$1", [linkId]);
        const link = linkRes.rows[0];
        if (!link) return json({ error: "not_found" }, 404);
        if (link.company_id !== resolved.tenant.companyId) return json({ error: "refused", reason: "company_mismatch" }, 403);
        if (link.reviewer_user_id !== resolved.tenant.userId) return json({ error: "refused", reason: "wrong_reviewer" }, 403);
        if (link.used) return json({ error: "refused", reason: "link_used" }, 403);
        if (!can(resolved.tenant.role, "approve")) return json({ error: "refused", reason: "role_forbidden" }, 403);
        const pendingRes = await client.query("select id, requested_by from tenant_pending_actions where id=$1 and company_id=current_setting('app.company_id', true)", [link.action_id]);
        if (!pendingRes.rows[0]) return json({ error: "not_found" }, 404);
        if (String(pendingRes.rows[0].requested_by) === resolved.tenant.userId) return json({ error: "refused", reason: "self_approval_forbidden" }, 403);
        const actionRes = await client.query("update tenant_pending_actions set status='approved' where id=$1 and company_id=current_setting('app.company_id', true) returning id, company_id, status", [link.action_id]);
        if (!actionRes.rows[0]) return json({ error: "not_found" }, 404);
        await client.query("update tenant_approval_links set used=true where id=$1", [linkId]);
        return json({ approved: true, action: actionRes.rows[0] });
      });
    }

    if (!path.startsWith("/api/v1/")) return null;

    const action = actionFor(methodOf(req), path);
    if (!action) return json({ error: "not_found" }, 404);

    const resolved = await resolveTenant({
      session: authSession,
      memberships: store,
      bodyCompanyId: body?.companyId ?? null,
      headerCompanyId: headerCompany ?? queryCompany,
      pathCompanyId: pathCompany,
      requestText: rawBody,
    });
    if (!resolved.ok) return json({ error: "refused", reason: resolved.reason }, resolved.status);
    if (!can(resolved.tenant.role, action)) return json({ error: "refused", reason: "role_forbidden" }, 403);
    const t = resolved.tenant;

    return await withTx(pool, async (client) => {
      await setTenantContext((text, params) => client.query(text, params), t.companyId);

      if (path === "/api/v1/records" && req.method === "GET") {
        const rows = await client.query("select id, company_id, amount_pkr, note, created_by, created_at from tenant_expenses where company_id = current_setting('app.company_id', true) order by created_at desc limit 50");
        return json({ companyId: t.companyId, records: rows.rows });
      }
      if (path === "/api/v1/expenses" && req.method === "POST") {
        const amount = String(body?.amountPkr ?? "0");
        const note = String(body?.note ?? "");
        const setting = await client.query("select approval_threshold_pkr from tenant_settings where company_id=current_setting('app.company_id', true) limit 1");
        const threshold = Number(setting.rows[0]?.approval_threshold_pkr ?? 25000);
        const amtNum = Number(String(amount).replace(/,/g, ""));
        if (amtNum >= threshold) {
          const actionId = `act_${crypto.randomUUID()}`;
          const pending = await client.query(
            "insert into tenant_pending_actions (id, company_id, kind, status, requested_by) values ($1, current_setting('app.company_id', true), 'expense_approval', 'pending', $2) returning id, company_id, status, requested_by",
            [actionId, t.userId],
          );
          return json({ pendingApproval: true, thresholdPkr: threshold, action: pending.rows[0], amountPkr: amount });
        }
        const rows = await client.query(
          "insert into tenant_expenses (id, company_id, amount_pkr, note, created_by) values ($1, current_setting('app.company_id', true), $2, $3, $4) returning id, company_id, amount_pkr, note, created_by",
          [`exp_${crypto.randomUUID()}`, amount, note, t.userId],
        );
        return json({ expense: rows.rows[0], thresholdPkr: threshold });
      }
      if (path.startsWith("/api/v1/approvals/") && req.method === "POST") {
        const actionId = path.split("/").pop() || "";
        const pendingRes = await client.query("select id, requested_by from tenant_pending_actions where id=$1 and company_id=current_setting('app.company_id', true)", [actionId]);
        if (!pendingRes.rows[0]) return json({ error: "not_found" }, 404);
        if (String(pendingRes.rows[0].requested_by) === t.userId) return json({ error: "refused", reason: "self_approval_forbidden" }, 403);
        const rows = await client.query("update tenant_pending_actions set status='approved' where id=$1 and company_id=current_setting('app.company_id', true) returning id, company_id, status", [actionId]);
        if (!rows.rows[0]) return json({ error: "not_found" }, 404);
        return json({ approved: true, action: rows.rows[0] });
      }
      if (path === "/api/v1/invitations" && req.method === "POST") {
        const email = String(body?.email ?? "");
        const role = String(body?.role ?? "viewer");
        if (!email) return json({ error: "email_required" }, 400);
        const id = `inv_${crypto.randomUUID()}`;
        const rows = await client.query(
          "insert into tenant_invitations (id, company_id, email, role, status, invited_by) values ($1, current_setting('app.company_id', true), $2, $3, 'pending', $4) returning id, company_id, email, role, status",
          [id, email, role, t.userId],
        );
        return json({ invited: true, invitation: rows.rows[0], inviteLink: `/accept-invite?token=${encodeURIComponent(id)}`, delivery: "local_capture_no_email" });
      }

      if (path === "/api/v1/whatsapp/link-code" && req.method === "POST") {
        // Any signed-in active member of the active org may link their own number (viewer allowed to link; still can't record).
        const phone = String(body?.phone ?? "").trim();
        if (!phone) return json({ error: "phone_required" }, 400);
        const code = String(Math.floor(100000 + Math.random() * 900000));
        const codeHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)))).map((b)=>b.toString(16).padStart(2,"0")).join("");
        const expiresAtMs = Date.now() + 10 * 60 * 1000;
        const id = `wac_${crypto.randomUUID()}`;
        await client.query(
          "insert into whatsapp_link_codes (id, phone, company_id, user_id, role, code_hash, expires_at, used, attempts, locked) values ($1,$2,current_setting('app.company_id', true),$3,$4,$5,to_timestamp($6/1000.0),false,0,false)",
          [id, phone, t.userId, t.role, codeHash, expiresAtMs],
        );
        // return code once; only hash stored
        return json({ ok: true, phone, companyId: t.companyId, code, expiresAt: new Date(expiresAtMs).toISOString() });
      }

      if (path === "/api/v1/settings" && (req.method === "PATCH" || req.method === "POST")) {
        // owner-only (action mapping enforces). tenant scoped by set_config.
        const current = await client.query("select company_id, display_name, approval_threshold_pkr from tenant_settings where company_id=current_setting('app.company_id', true) limit 1");
        const oldRow = current.rows[0] || null;
        const newName = body?.displayName !== undefined ? String(body.displayName) : (oldRow?.display_name ?? null);
        const newThreshold = body?.approvalThresholdPkr !== undefined ? Number(body.approvalThresholdPkr) : Number(oldRow?.approval_threshold_pkr ?? 25000);
        await client.query(
          `insert into tenant_settings (company_id, display_name, approval_threshold_pkr, updated_by, updated_at)
           values (current_setting('app.company_id', true), $1, $2, $3, now())
           on conflict (company_id) do update set display_name=excluded.display_name, approval_threshold_pkr=excluded.approval_threshold_pkr, updated_by=excluded.updated_by, updated_at=now()`,
          [newName, newThreshold, t.userId],
        );
        await client.query(
          "insert into tenant_settings_audit (id, company_id, changed_by, old_threshold_pkr, new_threshold_pkr, old_display_name, new_display_name) values ($1,current_setting('app.company_id', true),$2,$3,$4,$5,$6)",
          [`aud_${crypto.randomUUID()}`, t.userId, oldRow?.approval_threshold_pkr ?? null, newThreshold, oldRow?.display_name ?? null, newName],
        );
        return json({ ok: true, companyId: t.companyId, settings: { displayName: newName, approvalThresholdPkr: newThreshold, updatedBy: t.userId } });
      }

      return json({ error: "not_found" }, 404);
    });
  } finally {
    await pool.end().catch(() => {});
  }
}

function methodOf(req: Request) { return req.method.toUpperCase(); }
function actionFor(method: string, path: string) {
  if (path.startsWith("/api/v1/approvals/") && method === "POST") return "approve" as const;
  if (path === "/api/v1/invitations" && method === "POST") return "invite" as const;
  if (path === "/api/v1/expenses" && method === "POST") return "record" as const;
  if (path === "/api/v1/settings" && (method === "PATCH" || method === "POST")) return "settings" as const;
  if (path === "/api/v1/whatsapp/link-code" && method === "POST") return "read" as const; // any active member may link own number
  if (method === "GET") return "read" as const;
  return null;
}

async function withTx<T>(pool: any, fn: (client: any) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const r = await fn(client);
    await client.query("commit");
    return r;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
