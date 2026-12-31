// Step 20 tenant test harness (deterministic, no paid API, no Neon, no WhatsApp setup).
// Calls routes/tools as signed-in member. Uses in-memory stubs.

import { makeState, handleApi, handleApprovalLink, callTool } from "../../src/tenant/app";
import { handleWhatsAppWebhook, resetWhatsAppStub, TEST_APP_SECRET, createMemoryWhatsAppStore } from "../../src/channels/whatsapp";
import { createHmac } from "node:crypto";
import type { AppState } from "../../src/tenant/app";
import type { AuthSession, Role } from "../../src/tenant/types";

export function createTenantHarness() {
  resetWhatsAppStub();
  const state: AppState = makeState();
  const waStore = createMemoryWhatsAppStore(state);

  // Two made-up companies (synthetic only)
  state.companies.push({ id: "company-a", name: "Shop A (made-up)" });
  state.companies.push({ id: "company-b", name: "Shop B (made-up)" });

  // Members
  state.memberships.push(
    { userId: "user-a-owner", companyId: "company-a", role: "owner", active: true },
    { userId: "user-a-viewer", companyId: "company-a", role: "viewer", active: true },
    { userId: "user-a-reviewer", companyId: "company-a", role: "reviewer", active: true },
    { userId: "user-b-owner", companyId: "company-b", role: "owner", active: true },
  );

  // Company B has a record A must never see
  state.expenses.push({ id: "exp-b-1", companyId: "company-b", amountPkr: "9900", note: "B-only record", createdBy: "user-b-owner" });
  // Company A has its own record
  state.expenses.push({ id: "exp-a-1", companyId: "company-a", amountPkr: "1100", note: "A-only record", createdBy: "user-a-owner" });

  // Pending approval in B (A must not approve)
  state.pendingActions.push({ id: "act-b-approve-1", companyId: "company-b", kind: "approval", status: "pending", requestedBy: "user-b-owner" });
  // Pending approval in A (for legitimate reviewer test)
  state.pendingActions.push({ id: "act-a-approve-1", companyId: "company-a", kind: "approval", status: "pending", requestedBy: "user-a-owner" });

  // Approval links
  state.approvalLinks.push({ id: "link-a-1", companyId: "company-a", actionId: "act-a-approve-1", reviewerUserId: "user-a-reviewer", used: false });
  state.approvalLinks.push({ id: "link-b-1", companyId: "company-b", actionId: "act-b-approve-1", reviewerUserId: "user-b-owner", used: false });

  // Linked phones
  state.phoneLinks.push({ phone: "923000000001", userId: "user-a-owner", companyId: "company-a", role: "owner", active: true });
  state.phoneLinks.push({ phone: "923000000002", userId: "user-a-viewer", companyId: "company-a", role: "viewer", active: true });
  // 923000000099 is unlinked

  // Better Auth-shaped session source (userId + activeOrganizationId only).
  // Role/active are NOT trusted from session; tenant module re-checks membership in DB/store.
  function sessionFor(userId: string): AuthSession {
    const m = state.memberships.find((x) => x.userId === userId);
    if (!m) throw new Error(`unknown user ${userId}`);
    return { userId: m.userId, activeOrganizationId: m.companyId };
  }

  // Stale session: token still carries activeOrganizationId; membership was removed in store.
  function staleSessionFor(userId: string): AuthSession {
    const m = state.memberships.find((x) => x.userId === userId);
    if (!m) throw new Error(`unknown user ${userId}`);
    return { userId: m.userId, activeOrganizationId: m.companyId };
  }

  return {
    state,
    sessionFor,
    staleSessionFor,

    api(asUserId: string, input: { method: string; path: string; body?: any; headers?: Record<string, string> }, opts?: { stale?: boolean }) {
      const session = opts?.stale ? staleSessionFor(asUserId) : sessionFor(asUserId);
      return handleApi(state, { session, ...input });
    },

    approvalLink(asUserId: string | null, linkId: string, opts?: { stale?: boolean }) {
      const session = asUserId ? (opts?.stale ? staleSessionFor(asUserId) : sessionFor(asUserId)) : null;
      return handleApprovalLink(state, { session, linkId });
    },

    tool(asUserId: string, tool: string, args: any, opts?: { stale?: boolean }) {
      const session = opts?.stale ? staleSessionFor(asUserId) : sessionFor(asUserId);
      return callTool(state, { session, tool, args });
    },

    removeMember(userId: string) {
      const m = state.memberships.find((x) => x.userId === userId);
      if (m) m.active = false;
      for (const p of state.phoneLinks) if (p.userId === userId) p.active = false;
    },

    waStore,
    whatsapp(input: { signature?: string; from: string; text: string; messageId?: string; image?: boolean; audio?: boolean; document?: boolean; mediaId?: string }) {
      const type = input.image ? "image" : input.audio ? "audio" : input.document ? "document" : "text";
      const mediaId = input.mediaId ?? "media-1";
      const message: any = { id: input.messageId ?? "wamid-1", from: input.from, type };
      if (type === "text") message.text = { body: input.text };
      if (type === "image") { message.image = { id: mediaId, caption: input.text || undefined }; }
      if (type === "audio") { message.audio = { id: mediaId }; if (input.text) message.audio.caption = input.text; }
      if (type === "document") { message.document = { id: mediaId, filename: "doc.pdf" }; if (input.text) message.document.caption = input.text; }
      const payload = { entry: [{ changes: [{ value: { messages: [message] } }] }] };
      const rawBody = JSON.stringify(payload);
      const signature = input.signature === "valid-test-signature"
        ? "sha256=" + createHmac("sha256", TEST_APP_SECRET).update(rawBody).digest("hex")
        : input.signature;
      return handleWhatsAppWebhook(state, { signature, rawBody, payload, appSecret: TEST_APP_SECRET });
    },
  };
}
