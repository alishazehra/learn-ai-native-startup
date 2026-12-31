import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";

describe("Step 20 WhatsApp conversation pinning", () => {
  it("same linked member reuses same pinned conversation", async () => {
    const h = createTenantHarness();
    const first = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 4250 receipt", messageId: "wamid-pin-1" });
    expect(first.accepted).toBe(true);
    const pin1 = await (h.waStore as any).getConversationPin("company-a", "user-a-owner");
    expect(pin1?.conversationKey).toBe("company:company-a:member:user-a-owner");

    const second = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 100 receipt", messageId: "wamid-pin-2" });
    expect(second.accepted).toBe(true);
    const pin2 = await (h.waStore as any).getConversationPin("company-a", "user-a-owner");
    expect(pin2?.conversationKey).toBe("company:company-a:member:user-a-owner");
  });

  it("second member in same company gets different conversation", async () => {
    const h = createTenantHarness();
    // owner (already linked)
    await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 100 receipt", messageId: "wamid-pin-a1" });
    // link reviewer as different member in same company
    h.state.phoneLinks.push({ phone: "923000000003", userId: "user-a-reviewer", companyId: "company-a", role: "reviewer", active: true } as any);
    await h.whatsapp({ signature: "valid-test-signature", from: "923000000003", text: "paid Metro Flour 200 receipt", messageId: "wamid-pin-a2" });

    const ownerPin = await (h.waStore as any).getConversationPin("company-a", "user-a-owner");
    const reviewerPin = await (h.waStore as any).getConversationPin("company-a", "user-a-reviewer");
    expect(ownerPin?.conversationKey).toBe("company:company-a:member:user-a-owner");
    expect(reviewerPin?.conversationKey).toBe("company:company-a:member:user-a-reviewer");
    expect(ownerPin?.conversationKey).not.toBe(reviewerPin?.conversationKey);
  });

  it("same person in another company gets different conversation", async () => {
    const h = createTenantHarness();
    // make user-a-owner also member of company-b (made-up test case)
    h.state.memberships.push({ userId: "user-a-owner", companyId: "company-b", role: "owner", active: true } as any);
    // link number in company-a
    await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 100 receipt", messageId: "wamid-pin-c1" });
    // link separate number for same person in company-b
    h.state.phoneLinks.push({ phone: "923000000009", userId: "user-a-owner", companyId: "company-b", role: "owner", active: true } as any);
    await h.whatsapp({ signature: "valid-test-signature", from: "923000000009", text: "paid Metro Flour 200 receipt", messageId: "wamid-pin-c2" });

    const aPin = await (h.waStore as any).getConversationPin("company-a", "user-a-owner");
    const bPin = await (h.waStore as any).getConversationPin("company-b", "user-a-owner");
    expect(aPin?.conversationKey).toBe("company:company-a:member:user-a-owner");
    expect(bPin?.conversationKey).toBe("company:company-b:member:user-a-owner");
    expect(aPin?.conversationKey).not.toBe(bPin?.conversationKey);
  });

  it("forced mismatched pin is refused with nothing recorded", async () => {
    const h = createTenantHarness();
    // force wrong pin for this member (points at different member's conversation key)
    await (h.waStore as any).forceConversationPin("company-a", "user-a-owner", "company:company-a:member:user-a-reviewer");
    const before = h.state.expenses.length;
    const res = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 4250 receipt", messageId: "wamid-pin-mismatch" });
    expect(res.status).toBe(403);
    expect(res.accepted).toBe(false);
    expect(String(res.action)).toContain("pin_mismatch");
    expect(h.state.expenses.length).toBe(before);
  });
});
