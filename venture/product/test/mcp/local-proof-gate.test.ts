import { describe, expect, it } from "vitest";
import { resolveMcpIdentity } from "../../src/mcp/connector";

function reqWithBearer(token: string) {
  return new Request("http://127.0.0.1:8787/mcp", { headers: { authorization: `Bearer ${token}` } });
}

describe("MCP local proof token gate", () => {
  it("production mode (no MCP_LOCAL_DEV_PROOF) refuses local proof tokens", async () => {
    const id = await resolveMcpIdentity({} as any, reqWithBearer("local-owner-a"));
    expect(id.kind).toBe("expired_token");
  });

  it("local-dev mode (MCP_LOCAL_DEV_PROOF=1) accepts local proof tokens", async () => {
    const id: any = await resolveMcpIdentity({ MCP_LOCAL_DEV_PROOF: "1" } as any, reqWithBearer("local-owner-a"));
    expect(id.kind).toBe("session");
    expect(id.session.userId).toBe("user-a-owner");
    expect(id.session.activeOrganizationId).toBe("company-a");
  });

  it("missing token is refused", async () => {
    const id = await resolveMcpIdentity({} as any, new Request("http://127.0.0.1:8787/mcp"));
    expect(id.kind).toBe("missing_token");
  });
});
