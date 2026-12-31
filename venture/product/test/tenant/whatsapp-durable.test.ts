import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";
import { handleWhatsAppWebhook, type WhatsAppStore } from "../../src/channels/whatsapp";
import { createHmac } from "node:crypto";

function makePersistentStore(backing: {
  processed: Set<string>;
  links: Map<string, { phone: string; companyId: string; userId: string; role: any; active: boolean }>;
  last: Map<string, number>;
  pins: Map<string, { companyId: string; memberId: string; conversationKey: string }>;
}) : WhatsAppStore {
  return {
    async isProcessed(id) { return backing.processed.has(id); },
    async markProcessed(id) { backing.processed.add(id); },
    async getLink(phone) { return backing.links.get(phone) ?? null; },
    async upsertLink(link) { backing.links.set(link.phone, { ...link, active: true }); },
    async deactivateLinks(phone) { const l = backing.links.get(phone); if (l) l.active = false; },
    async saveCode() {},
    async getCode() { return null; },
    async markCodeUsed() {},
    async bumpCodeAttempts() { return { attempts: 0, locked: false }; },
    async getLastInbound(phone) { return backing.last.get(phone) ?? null; },
    async setLastInbound(phone, _c, atMs) { backing.last.set(phone, atMs); },
    async getConversationPin(companyId, memberId) { return backing.pins.get(`${companyId}::${memberId}`) ?? null; },
    async getConversationPinByKey(conversationKey) { for (const p of backing.pins.values()) { if (p.conversationKey === conversationKey) return p; } return null; },
    async pinConversation(companyId, memberId, conversationKey) {
      const existing = backing.pins.get(`${companyId}::${memberId}`);
      if (existing) return existing;
      const pin = { companyId, memberId, conversationKey };
      backing.pins.set(`${companyId}::${memberId}`, pin);
      return pin;
    },
  };
}

describe("Step 20 WhatsApp durable dedupe", () => {
  it("dedupe survives store re-create (simulated restart)", async () => {
    const h = createTenantHarness();
    const backing = { processed: new Set<string>(), links: new Map(), last: new Map(), pins: new Map() };
    backing.links.set("923000000001", { phone: "923000000001", companyId: "company-a", userId: "user-a-owner", role: "owner", active: true });

    const payload = { entry: [{ changes: [{ value: { messages: [{ id: "wamid-durable-1", from: "923000000001", type: "text", text: { body: "paid Metro Flour 4250 receipt" } }] } }] }] };
    const rawBody = JSON.stringify(payload);
    const signature = "sha256=" + createHmac("sha256", "step20-test-app-secret").update(rawBody).digest("hex");

    const store1 = makePersistentStore(backing);
    const r1 = await handleWhatsAppWebhook(h.state, { signature, rawBody, payload, appSecret: "step20-test-app-secret", store: store1 });
    expect(r1.accepted).toBe(true);
    expect(r1.action).toBe("recorded_expense");

    // "restart": new store instance, same backing
    const store2 = makePersistentStore(backing);
    const r2 = await handleWhatsAppWebhook(h.state, { signature, rawBody, payload, appSecret: "step20-test-app-secret", store: store2 });
    expect(r2.deduped).toBe(true);
    expect(r2.accepted).toBe(false);

    const a = h.state.expenses.filter((e) => e.companyId === "company-a" && e.amountPkr === "4250");
    expect(a.length).toBe(1);
  });
});
