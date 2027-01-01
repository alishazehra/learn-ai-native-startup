import { env } from "cloudflare:workers";

export { PiDurableWorker } from "./pi-worker";
export { SdkWorker } from "./sdk-worker";
export { Step18Worker } from "./step18-worker";
export { MonthlyCloseWorkflow } from "./step19/monthly-close.workflow";
export { CoordinatorDO } from "./step19/coordinator";
export { ReviewDraftDO } from "./screens/review-draft-do";
import { handleOutboxBatch } from "./step19/queue-consumer";
import { OutboxStore } from "./step19/webhook-outbox";
import { handleMountedTenantRoutes } from "./tenant/worker-api";
import { handleWhatsAppRoute } from "./channels/whatsapp-worker";
// Step 21 MCP connector is lazy-loaded so tests that import the worker entrypoint
// don't require the optional MCP SDK peer dependency.

type Env = {
  PI_WORKER: any;
  SDK_WORKER: any;
  STEP18_WORKER: any;
  MONTHLY_CLOSE_WORKFLOW?: any;
  COORDINATOR?: any;
};

const _outboxStore = new OutboxStore(); // local proof only; real deployment should persist handled IDs durably

export default {
  async fetch(request: Request, _env: unknown, ctx: any): Promise<Response> {
    const url = new URL(request.url);
    // Step 21: MCP connector (stateless). Auth resolved per call; company/role from session.
    if (url.pathname === "/mcp") {
      const cors = {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
        "access-control-allow-headers": "authorization,content-type,accept,mcp-protocol-version,mcp-session-id,last-event-id",
        "access-control-expose-headers": "WWW-Authenticate,mcp-session-id",
        "access-control-max-age": "86400",
      };
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      const { handleMcpRequest } = await import("./mcp/connector");
      const res = await handleMcpRequest(request, env as unknown as any, ctx);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    }
    // Step 20: WhatsApp webhook (GET verify + POST signed). Secrets from env only.
    if (url.pathname === "/channels/whatsapp") {
      const wa = await handleWhatsAppRoute(request, env as unknown as Env);
      if (wa) return wa;
    }
    // Step 20/21: auth + tenant-guarded API + OAuth/MCP discovery metadata. No route takes company ID.
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/approvals/") ||
      url.pathname.startsWith("/.well-known/") ||
      url.pathname.startsWith("/oauth2/") ||
      url.pathname === "/sign-in" ||
      url.pathname === "/consent"
    ) {
      const tenantRes = await handleMountedTenantRoutes(request, env as unknown as Env);
      if (tenantRes) return tenantRes;
    }
    if (url.pathname.startsWith("/pi/")) {
      const id = (env as unknown as Env).PI_WORKER.idFromName("ledger-desk-pi");
      const stub = (env as unknown as Env).PI_WORKER.get(id);
      const innerUrl = new URL(request.url);
      innerUrl.pathname = url.pathname.replace(/^\/pi/, "") || "/";
      return stub.fetch(new Request(innerUrl.toString(), request));
    }
    if (url.pathname.startsWith("/sdk/")) {
      const id = (env as unknown as Env).SDK_WORKER.idFromName("ledger-desk-sdk");
      const stub = (env as unknown as Env).SDK_WORKER.get(id);
      const innerUrl = new URL(request.url);
      innerUrl.pathname = url.pathname.replace(/^\/sdk/, "") || "/";
      return stub.fetch(new Request(innerUrl.toString(), request));
    }
    if (url.pathname.startsWith("/step18/")) {
      const companyId = url.searchParams.get("companyId") || "company-fixed-test";
      const conversationId = url.searchParams.get("conversationId") || "conv-proof";
      const name = `company:${companyId}:conversation:${conversationId}`;
      const id = (env as unknown as Env).STEP18_WORKER.idFromName(name);
      const stub = (env as unknown as Env).STEP18_WORKER.get(id);
      const innerUrl = new URL(request.url);
      innerUrl.pathname = url.pathname.replace(/^\/step18/, "") || "/";
      const headers = new Headers(request.headers);
      headers.set("x-do-name", name);
      return stub.fetch(new Request(innerUrl.toString(), { method: request.method, headers, body: request.body }));
    }
    if (url.pathname.startsWith("/step19/close")) {
      const e = env as unknown as Env;
      if (!e.MONTHLY_CLOSE_WORKFLOW) return Response.json({ ok: false, error: "MONTHLY_CLOSE_WORKFLOW binding missing" }, { status: 501 });
      const companyId = url.searchParams.get("companyId") || "company-fixed-test";
      const month = url.searchParams.get("month") || "2026-12";
      const runId = `company:${companyId}:close:${month}`; // stable ID (logical)
      const workflowInstanceId = runId.replace(/[^a-zA-Z0-9_-]/g, "_"); // workflow engine requires safe chars
      if (url.pathname.endsWith("/status")) {
        const instance = await e.MONTHLY_CLOSE_WORKFLOW.get(workflowInstanceId);
        const status = await instance.status();
        return Response.json({ ok: true, runId, workflowInstanceId, status });
      }
      if (url.pathname.endsWith("/event")) {
        const type = url.searchParams.get("type") || "owner_answers";
        const instance = await e.MONTHLY_CLOSE_WORKFLOW.get(workflowInstanceId);
        await instance.sendEvent({ type, payload: { approved: true } });
        const status = await instance.status();
        return Response.json({ ok: true, runId, workflowInstanceId, sent: type, status });
      }
      // start (idempotent by stable ID via create/get semantics)
      let instance;
      let createError: string | undefined;
      try {
        instance = await e.MONTHLY_CLOSE_WORKFLOW.create({ id: workflowInstanceId, params: { companyId, month, callerToken: `token:${companyId}:u1:owner` } });
      } catch (err: any) {
        createError = String(err?.message ?? err);
        try {
          instance = await e.MONTHLY_CLOSE_WORKFLOW.get(workflowInstanceId);
        } catch (getErr: any) {
          return Response.json({ ok: false, runId, workflowInstanceId, createError, getError: String(getErr?.message ?? getErr) }, { status: 500 });
        }
      }
      const status = await instance.status();
      return Response.json({ ok: true, runId, workflowInstanceId, status, started: !createError, createError });
    }
    if (url.pathname.startsWith("/step19/coordinator")) {
      const e = env as unknown as Env;
      if (!e.COORDINATOR) return Response.json({ ok: false, error: "COORDINATOR binding missing" }, { status: 501 });
      const name = url.searchParams.get("name") || "coordinator-default";
      const id = e.COORDINATOR.idFromName(name);
      const stub = e.COORDINATOR.get(id);
      const innerUrl = new URL(request.url);
      innerUrl.pathname = url.pathname.replace(/^\/step19\/coordinator/, "") || "/";
      return stub.fetch(new Request(innerUrl.toString(), { method: request.method, headers: request.headers, body: request.body }));
    }
    return new Response("Ledger Desk product worker (Step 16/18).", { status: 200 });
  },

  async queue(batch: any): Promise<void> {
    // Reuses existing accept-once consumer. Ack only after handled; duplicate acked without re-handling.
    // Local proof only: in-memory store (real deployment should persist handled IDs durably).
    await handleOutboxBatch(batch, _outboxStore, async () => {
      // real handler would start per-company workflow / apply side effect
    });
  },
};
