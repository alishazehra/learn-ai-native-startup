import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";
import { consumeLinkCode, createLinkCode, resetWhatsAppStub } from "../../src/channels/whatsapp";

describe("Step 20 WhatsApp number linking (local, no Meta)", () => {
  it("links number with valid one-time code to the signed-in member/company", async () => {
    resetWhatsAppStub();
    const h = createTenantHarness();
    const created = await createLinkCode(h.state, { phone: "923000000099", userId: "user-a-owner", companyId: "company-a", code: "123456", now: 1000, ttlMs: 60000 });
    expect(created.ok).toBe(true);
    const consumed = await consumeLinkCode(h.state, { phone: "923000000099", code: "123456", now: 2000 });
    expect(consumed.ok).toBe(true);
    if (consumed.ok) {
      expect(consumed.linked.companyId).toBe("company-a");
      expect(consumed.linked.userId).toBe("user-a-owner");
      expect(consumed.linked.role).toBe("owner");
    }
  });

  it("wrong code is refused", async () => {
    resetWhatsAppStub();
    const h = createTenantHarness();
    await createLinkCode(h.state, { phone: "923000000099", userId: "user-a-owner", companyId: "company-a", code: "123456", now: 1000, ttlMs: 60000 });
    const bad = await consumeLinkCode(h.state, { phone: "923000000099", code: "000000", now: 2000 });
    expect(bad.ok).toBe(false);
  });

  it("expired code is refused", async () => {
    resetWhatsAppStub();
    const h = createTenantHarness();
    await createLinkCode(h.state, { phone: "923000000099", userId: "user-a-owner", companyId: "company-a", code: "123456", now: 1000, ttlMs: 1000 });
    const expired = await consumeLinkCode(h.state, { phone: "923000000099", code: "123456", now: 5000 });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.reason).toBe("code_expired");
  });

  it("reused code is refused", async () => {
    resetWhatsAppStub();
    const h = createTenantHarness();
    await createLinkCode(h.state, { phone: "923000000099", userId: "user-a-owner", companyId: "company-a", code: "123456", now: 1000, ttlMs: 60000 });
    const first = await consumeLinkCode(h.state, { phone: "923000000099", code: "123456", now: 2000 });
    expect(first.ok).toBe(true);
    const reused = await consumeLinkCode(h.state, { phone: "923000000099", code: "123456", now: 3000 });
    expect(reused.ok).toBe(false);
    if (!reused.ok) expect(reused.reason).toBe("code_used");
  });

  it("relink requires new code and replaces old link", async () => {
    resetWhatsAppStub();
    const h = createTenantHarness();
    // link to A owner
    await createLinkCode(h.state, { phone: "923000000099", userId: "user-a-owner", companyId: "company-a", code: "111111", now: 1000, ttlMs: 60000 });
    await consumeLinkCode(h.state, { phone: "923000000099", code: "111111", now: 2000 });
    // relink to B owner with new code
    await createLinkCode(h.state, { phone: "923000000099", userId: "user-b-owner", companyId: "company-b", code: "222222", now: 3000, ttlMs: 60000 });
    const relinked = await consumeLinkCode(h.state, { phone: "923000000099", code: "222222", now: 4000 });
    expect(relinked.ok).toBe(true);
    const active = h.state.phoneLinks.filter((p) => p.phone === "923000000099" && p.active);
    expect(active.length).toBe(1);
    expect(active[0]!.companyId).toBe("company-b");
    expect(active[0]!.userId).toBe("user-b-owner");
  });

  it("locks out after 5 wrong code attempts per number", async () => {
    resetWhatsAppStub();
    const h = createTenantHarness();
    await createLinkCode(h.state, { phone: "923000000099", userId: "user-a-owner", companyId: "company-a", code: "123456", now: 1000, ttlMs: 60000 });
    for (let i = 0; i < 5; i++) {
      const r = await consumeLinkCode(h.state, { phone: "923000000099", code: "000000", now: 2000 + i });
      expect(r.ok).toBe(false);
    }
    const locked = await consumeLinkCode(h.state, { phone: "923000000099", code: "123456", now: 3000 });
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.reason).toBe("locked_out");
  });
});

