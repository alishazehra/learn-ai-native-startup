// Step 19 part 1: coordinator per worker (local/stub runtime) + real DO (part 4 gap fix).
// Holds budget, lock per company+period, and stop switch.
// Stop switch stops new work but lets a running step finish.

import { DurableObject } from "cloudflare:workers";

export type LockKey = string; // company:<id>:close:<yyyy-mm>

export type CoordinatorState = {
  budgetCents: number;
  spentCents: number;
  locks: string[];
  stopNewWork: boolean;
  runningSteps: Array<[string, { companyId: string; month: string; step: string; status: "running" | "finished" }]>;
};

export class Coordinator {
  private budgetCents: number;
  private spentCents = 0;
  private locks = new Set<LockKey>();
  private stopNewWork = false;
  private runningSteps = new Map<string, { companyId: string; month: string; step: string; status: "running" | "finished" }>();

  constructor(opts?: { budgetCents?: number; state?: CoordinatorState }) {
    this.budgetCents = opts?.state?.budgetCents ?? opts?.budgetCents ?? 100_000;
    if (opts?.state) {
      this.spentCents = opts.state.spentCents;
      this.locks = new Set(opts.state.locks);
      this.stopNewWork = opts.state.stopNewWork;
      this.runningSteps = new Map(opts.state.runningSteps);
    }
  }

  snapshot(): CoordinatorState {
    return {
      budgetCents: this.budgetCents,
      spentCents: this.spentCents,
      locks: [...this.locks],
      stopNewWork: this.stopNewWork,
      runningSteps: [...this.runningSteps.entries()],
    };
  }

  getStopSwitch() {
    return this.stopNewWork;
  }

  setStopSwitch(value: boolean) {
    // stops new work; does NOT kill running steps
    this.stopNewWork = value;
    return { stopNewWork: this.stopNewWork };
  }

  canStartNewWork(): { ok: boolean; reason?: string } {
    if (this.stopNewWork) return { ok: false, reason: "stopped" };
    if (this.spentCents >= this.budgetCents) return { ok: false, reason: "budget_exceeded" };
    return { ok: true };
  }

  acquireLock(key: LockKey): boolean {
    if (this.locks.has(key)) return false;
    this.locks.add(key);
    return true;
  }

  releaseLock(key: LockKey) {
    this.locks.delete(key);
  }

  hasLock(key: LockKey) {
    return this.locks.has(key);
  }

  noteSpend(cents: number) {
    this.spentCents += cents;
  }

  startStep(stepId: string, info: { companyId: string; month: string; step: string }) {
    const gate = this.canStartNewWork();
    if (!gate.ok) return { ran: false as const, reason: gate.reason ?? "stopped", runningStepFinished: false };
    this.runningSteps.set(stepId, { ...info, status: "running" });
    return { ran: true as const, reason: "ok" as const };
  }

  finishStep(stepId: string) {
    const s = this.runningSteps.get(stepId);
    if (s) s.status = "finished";
    return { ran: true as const, runningStepFinished: true, reason: "ok" as const };
  }

  getRunningStepStatus(stepId: string) {
    const s = this.runningSteps.get(stepId);
    return { runningStepFinished: s?.status === "finished", status: s?.status ?? "unknown", stopNewWork: this.stopNewWork };
  }
}

export class CoordinatorDO extends DurableObject {
  private async load(): Promise<Coordinator> {
    const state = (await (this.ctx.storage as any).get("state")) as CoordinatorState | undefined;
    return new Coordinator(state ? { state } : { budgetCents: 100_000 });
  }
  private async save(c: Coordinator) {
    await (this.ctx.storage as any).put("state", c.snapshot());
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const c = await this.load();

    if (url.pathname === "/set-stop-switch" && request.method === "POST") {
      const body = await request.json() as { value: boolean };
      const res = c.setStopSwitch(!!body.value);
      await this.save(c);
      return Response.json(res);
    }
    if (url.pathname === "/acquire-lock" && request.method === "POST") {
      const body = await request.json() as { key: string };
      const acquired = c.acquireLock(body.key);
      await this.save(c);
      return Response.json({ acquired, key: body.key });
    }
    if (url.pathname === "/release-lock" && request.method === "POST") {
      const body = await request.json() as { key: string };
      c.releaseLock(body.key);
      await this.save(c);
      return Response.json({ released: true, key: body.key });
    }
    if (url.pathname === "/note-spend" && request.method === "POST") {
      const body = await request.json() as { cents: number };
      c.noteSpend(Number(body.cents));
      await this.save(c);
      return Response.json({ ok: true, state: c.snapshot() });
    }
    if (url.pathname === "/can-start" && request.method === "GET") {
      return Response.json(c.canStartNewWork());
    }
    if (url.pathname === "/start-step" && request.method === "POST") {
      const body = await request.json() as { stepId: string; companyId: string; month: string; step: string };
      const res = c.startStep(body.stepId, { companyId: body.companyId, month: body.month, step: body.step });
      await this.save(c);
      return Response.json(res);
    }
    if (url.pathname === "/finish-step" && request.method === "POST") {
      const body = await request.json() as { stepId: string };
      const res = c.finishStep(body.stepId);
      await this.save(c);
      return Response.json(res);
    }
    if (url.pathname === "/status" && request.method === "GET") {
      const stepId = url.searchParams.get("stepId") || "";
      return Response.json({ ...c.getRunningStepStatus(stepId), state: c.snapshot() });
    }
    if (url.pathname === "/state" && request.method === "GET") {
      return Response.json(c.snapshot());
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  }
}
