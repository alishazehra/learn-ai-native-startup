import { describe, expect, it } from "vitest";
import { SELF } from "cloudflare:test";
import { OutboxStore } from "../src/step19/webhook-outbox";
import { handleOutboxBatch } from "../src/step19/queue-consumer";
import { isFirstWorkingDay, startMonthlyCloseIfFirstWorkingDay } from "../src/step19/cron";
import { MonthlyCloseStore } from "../src/step19/monthly-close";

function makeMsg(id: string, body: any) {
  const m = { id, body, acked: false, retried: false, ack() { m.acked = true; }, retry() { m.retried = true; } };
  return m;
}

describe("Step 19 gap fixes (local proof)", () => {
  it("queue consumer: ack only after handled; duplicate acked without re-handling", async () => {
    const store = new OutboxStore();
    store.writeChangeAndOutbox({
      companyId: "company-a",
      change: "bank_feed:evt-1",
      event: { id: "evt-1", companyId: "company-a", kind: "bank_feed", payload: { x: 1 }, createdAt: "2026-12-30T00:00:00.000Z" },
    });

    let handledCount = 0;
    const handler = async () => { handledCount++; };

    const first = makeMsg("m1", { eventId: "evt-1" });
    const r1 = await handleOutboxBatch({ messages: [first] }, store, handler);
    expect(r1[0]).toMatchObject({ eventId: "evt-1", handled: true, acked: true });
    expect(first.acked).toBe(true);
    expect(first.retried).toBe(false);
    expect(handledCount).toBe(1);

    const dup = makeMsg("m2", { eventId: "evt-1" }); // duplicate delivery
    const r2 = await handleOutboxBatch({ messages: [dup] }, store, handler);
    expect(r2[0]).toMatchObject({ eventId: "evt-1", handled: false, reason: "duplicate", acked: true });
    expect(dup.acked).toBe(true);
    expect(dup.retried).toBe(false);
    expect(handledCount).toBe(1); // no re-handling
  });

  it("cron: first working day check skips weekend 1st and runs Monday", () => {
    // 2023-04-01 is a Saturday (weekend) => not first working day
    expect(isFirstWorkingDay(new Date("2023-04-01T09:00:00Z"))).toBe(false);
    // 2023-04-03 is Monday => first working day of April 2023
    expect(isFirstWorkingDay(new Date("2023-04-03T09:00:00Z"))).toBe(true);
    // 2023-04-04 is Tuesday => not first working day
    expect(isFirstWorkingDay(new Date("2023-04-04T09:00:00Z"))).toBe(false);
  });

  it("cron: does not start monthly close when not first working day", async () => {
    const store = new MonthlyCloseStore();
    const res = await startMonthlyCloseIfFirstWorkingDay(store, {
      companies: [{ companyId: "company-a" }],
      now: () => new Date("2023-04-01T09:00:00Z"), // Saturday 1st
    });
    expect(res.started).toBe(false);
    expect(res.reason).toBe("not_first_working_day");
    expect(store.countRuns("company-a", "2023-04")).toBe(0);
  });

  it("cron: starts once per company on first working day", async () => {
    const store = new MonthlyCloseStore();
    const res = await startMonthlyCloseIfFirstWorkingDay(store, {
      companies: [{ companyId: "company-a" }, { companyId: "company-b" }],
      now: () => new Date("2023-04-03T09:00:00Z"), // Monday, first working day
    });
    expect(res.started).toBe(true);
    expect(res.count).toBe(2);
    expect(store.countRuns("company-a", "2023-04")).toBe(1);
    expect(store.countRuns("company-b", "2023-04")).toBe(1);
  });

  it("worker fetch route forwards to CoordinatorDO lock acquire (not direct class call)", async () => {
    const base = "http://example.com/step19/coordinator";
    const r1 = await SELF.fetch(`${base}/acquire-lock?name=route-test-lock`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "company:company-a:close:2026-12" }),
    });
    const j1 = (await r1.json()) as any;
    expect(j1).toMatchObject({ acquired: true, key: "company:company-a:close:2026-12" });

    const r2 = await SELF.fetch(`${base}/acquire-lock?name=route-test-lock`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: "company:company-a:close:2026-12" }),
    });
    const j2 = (await r2.json()) as any;
    expect(j2).toMatchObject({ acquired: false, key: "company:company-a:close:2026-12" });
  });
});
