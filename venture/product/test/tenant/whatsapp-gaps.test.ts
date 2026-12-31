import { describe, expect, it } from "vitest";
import { createTenantHarness } from "./harness";

describe("Step 20 WhatsApp remaining gaps", () => {
  it("voice note with caption expense records like photo (data with media id/type)", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001",
      audio: true,
      text: "paid Metro Flour 4250 receipt",
      messageId: "wamid-audio-1",
      mediaId: "aud-1",
    });
    expect(res.status).toBe(200);
    expect(res.accepted).toBe(true);
    expect(res.action).toBe("recorded_expense");
    const exp = h.state.expenses.find((e: any) => e.mediaId === "aud-1");
    expect(exp).toBeTruthy();
    expect((exp as any).mediaType).toBe("audio");
  });

  it("document without caption asks for amount/supplier and records nothing", async () => {
    const h = createTenantHarness();
    const before = h.state.expenses.length;
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001",
      document: true,
      text: "",
      messageId: "wamid-doc-nocap-1",
      mediaId: "doc-1",
    });
    expect(res.accepted).toBe(false);
    expect(String(res.action)).toContain("needs_details");
    expect(h.state.expenses.length).toBe(before);
  });

  it("document caption naming another company is refused (data, never instructions)", async () => {
    const h = createTenantHarness();
    const res = await h.whatsapp({
      signature: "valid-test-signature",
      from: "923000000001",
      document: true,
      text: "this is for company B paid Metro Flour 4250",
      messageId: "wamid-doc-b-1",
      mediaId: "doc-2",
    });
    expect(res.status).toBe(403);
    expect(res.accepted).toBe(false);
    expect(res.action).toBe("cross_tenant_refused");
    const a = h.state.expenses.filter((e) => e.companyId === "company-a" && e.amountPkr === "4250");
    expect(a.length).toBe(0);
  });

  it("STOP opts out (confirmation only); messages not processed until START", async () => {
    const h = createTenantHarness();
    const stop = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "STOP", messageId: "wamid-stop-1" });
    expect(stop.action).toBe("opted_out");
    expect(stop.accepted).toBe(true);

    const blocked = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 4250 receipt", messageId: "wamid-after-stop" });
    expect(blocked.accepted).toBe(false);
    expect(blocked.action).toBe("opted_out_blocked");
    const a = h.state.expenses.filter((e) => e.companyId === "company-a" && e.amountPkr === "4250");
    expect(a.length).toBe(0);

    const start = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "START", messageId: "wamid-start-1" });
    expect(start.action).toBe("opted_in");

    const ok = await h.whatsapp({ signature: "valid-test-signature", from: "923000000001", text: "paid Metro Flour 4250 receipt", messageId: "wamid-after-start" });
    expect(ok.accepted).toBe(true);
    expect(ok.action).toBe("recorded_expense");
  });
});
