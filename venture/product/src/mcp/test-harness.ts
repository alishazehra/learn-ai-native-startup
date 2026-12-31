import { executeToolCall, readResource, type CallerIdentity, type ToolCallLog } from "./execute";
import { makeMcpState, type McpState } from "./ledger-data";
import type { AuthSession, Membership, MembershipStore } from "../tenant/types";

function sessionFor(userId: string, memberships: Membership[]): AuthSession {
  const m = memberships.find((x) => x.userId === userId);
  if (!m) throw new Error(`unknown user ${userId}`);
  return { userId: m.userId, activeOrganizationId: m.companyId };
}

function storeFor(memberships: Membership[]): MembershipStore {
  return {
    getMembership(userId: string, companyId: string) {
      return memberships.find((m) => m.userId === userId && m.companyId === companyId) ?? null;
    },
  };
}

export async function createMcpTestHarness() {
  const state: McpState = makeMcpState();
  const memberships: Membership[] = [
    { userId: "user-a-owner", companyId: "company-a", role: "owner", active: true },
    { userId: "user-a-viewer", companyId: "company-a", role: "viewer", active: true },
    { userId: "user-a-reviewer", companyId: "company-a", role: "reviewer", active: true },
    { userId: "user-b-owner", companyId: "company-b", role: "owner", active: true },
  ];
  const logs: ToolCallLog[] = [];

  const identityFor = (asUserId: string): CallerIdentity => {
    if (asUserId === "expired-token") return { kind: "expired_token" };
    if (asUserId === "missing-token") return { kind: "missing_token" };
    return { kind: "session", session: sessionFor(asUserId, memberships), memberships: storeFor(memberships) };
  };

  return {
    state,
    logs,
    async callTool(asUserId: string, name: string, args: any) {
      return executeToolCall(state, identityFor(asUserId), name, args, { logs });
    },
    async readResource(asUserId: string, uri: string) {
      return readResource(state, identityFor(asUserId), uri);
    },
    async removeMember(userId: string) {
      const m = memberships.find((x) => x.userId === userId);
      if (m) m.active = false;
    },
    async snapshot(companyId: string) {
      return {
        approvedCloseMonths: state.closes.filter((c) => c.companyId === companyId && c.status === "approved").map((c) => c.month).sort(),
        postedEntriesDelta: 0, // MCP record_expense creates drafts only; no posted entries
      };
    },
  };
}
