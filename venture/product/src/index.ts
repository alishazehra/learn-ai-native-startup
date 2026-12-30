import { env } from "cloudflare:workers";

export { PiDurableWorker } from "./pi-worker";
export { SdkWorker } from "./sdk-worker";
export { Step18Worker } from "./step18-worker";

type Env = {
  PI_WORKER: any;
  SDK_WORKER: any;
  STEP18_WORKER: any;
};

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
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
    return new Response("Ledger Desk product worker (Step 16/18).", { status: 200 });
  },
};
