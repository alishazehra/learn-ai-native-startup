import { consumeOutboxEventOnce, type OutboxEvent, type OutboxStore } from "./webhook-outbox";

// Queue consumer handler: calls existing accept-once consumer.
// Ack only after handled. Duplicate message acked without re-handling.

export type QueueMessageLike = { id: string; body: any; ack: () => void; retry: () => void };
export type QueueBatchLike = { messages: QueueMessageLike[] };

export async function handleOutboxBatch(
  batch: QueueBatchLike,
  store: OutboxStore,
  handler: (ev: OutboxEvent) => Promise<void>,
) {
  const results: Array<{ eventId: string; handled: boolean; reason: string; acked: boolean }> = [];
  for (const msg of batch.messages) {
    const eventId = String(msg.body?.eventId ?? msg.id);
    const res = await consumeOutboxEventOnce(store, eventId, handler);
    if (res.handled || res.reason === "duplicate") {
      msg.ack(); // ack after handled, or ack duplicate without re-handling
      results.push({ eventId, handled: res.handled, reason: res.reason, acked: true });
    } else {
      msg.retry();
      results.push({ eventId, handled: false, reason: res.reason, acked: false });
    }
  }
  return results;
}
