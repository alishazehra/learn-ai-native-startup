import { describe, expect, it } from "vitest";
import { handleMcpRequest } from "../../src/mcp/connector";

function req() {
  return new Request("http://localhost/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
}

describe("MCP fail-closed config", () => {
  it("returns 503 (not unauthenticated MCP) when DB/secret missing and local proof not set", async () => {
    const res = await handleMcpRequest(req(), {} as any, {} as any);
    expect(res.status).toBe(503);
    const body: any = await res.json();
    expect(body.error).toBe("mcp_unavailable");
  });

  it("does not fail-closed when local proof mode is explicitly enabled (dev only)", async () => {
    const res = await handleMcpRequest(req(), { MCP_LOCAL_DEV_PROOF: "1" } as any, {} as any);
    // Local proof mode still requires auth; but it must NOT be the 503 misconfig response.
    expect(res.status).not.toBe(503);
  });
});
