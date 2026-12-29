import { env } from "cloudflare:workers";

export { PiDurableWorker } from "./pi-worker";
export { SdkWorker } from "./sdk-worker";

type Env = {
  PI_WORKER: any;
  SDK_WORKER: any;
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
    return new Response("Ledger Desk product worker (Step 16).", { status: 200 });
  },
};
