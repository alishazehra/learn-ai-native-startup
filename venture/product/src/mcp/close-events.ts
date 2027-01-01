// Step 23: close events (IDs/count only, no record contents). Queue-backed in runtime; in-memory bus for tests.
export type CloseEventName = "close.waiting_for_you" | "close.ready_to_approve";

export type CloseEvent = {
  name: CloseEventName;
  companyId: string;
  closeId: string;
  month?: string;
  openQuestionsCount?: number;
};

function sanitizeEvent(event: CloseEvent & Record<string, unknown>): CloseEvent {
  // Allowlist only safe fields. Never carry record contents / question text / amounts.
  const base: CloseEvent = {
    name: event.name,
    companyId: String(event.companyId),
    closeId: String(event.closeId),
  };
  if (event.month) base.month = String(event.month);
  if (typeof event.openQuestionsCount === "number") base.openQuestionsCount = event.openQuestionsCount;
  return base;
}

export function createCloseEventSubscriber(): {
  subscribe: (userId: string, companyId: string) => void;
  publish: (event: CloseEvent & Record<string, unknown>) => void;
  delivered: (userId: string) => CloseEvent[];
} {
  const subs = new Map<string, string>(); // userId -> companyId
  const out = new Map<string, CloseEvent[]>();
  return {
    subscribe(userId: string, companyId: string) { subs.set(userId, companyId); },
    publish(event: CloseEvent & Record<string, unknown>) {
      const safe = sanitizeEvent(event);
      for (const [userId, companyId] of subs.entries()) {
        if (companyId !== safe.companyId) continue;
        const arr = out.get(userId) ?? [];
        arr.push(safe);
        out.set(userId, arr);
      }
    },
    delivered(userId: string) { return [...(out.get(userId) ?? [])]; },
  };
}

export async function publishCloseEventToQueue(queue: { send: (body: any) => Promise<void> } | undefined, event: CloseEvent & Record<string, unknown>) {
  const safe = sanitizeEvent(event);
  if (queue) await queue.send({ type: "close_event", event: safe });
  return safe;
}