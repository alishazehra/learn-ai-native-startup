// Step 19 part 2: signed webhook + outbox + accept-once consumer (local/stub runtime).
// - HMAC verify BEFORE anything.
// - Durable event ID => duplicate accepted once.
// - Company comes from verified payload/signature context, never untrusted input.
// - Outbox recorded in same transaction as the change; consumer accepts once.

export type BankWebhookPayload = {
  eventId: string;
  companyId: string;
  kind: "bank_feed";
  occurredAt: string;
  data: Record<string, unknown>;
};

function b64url(s: string) { return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_"); }
function unb64url(s: string) { const b = s.replace(/-/g, "+").replace(/_/g, "/"); return atob(b + "=".repeat((4 - (b.length % 4)) % 4)); }

async function hmac(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return b64url(String.fromCharCode(...new Uint8Array(sig)));
}

export async function signWebhookPayload(payload: BankWebhookPayload, secret: string): Promise<string> {
  const body = b64url(JSON.stringify(payload));
  return hmac(secret, body);
}

export async function verifyWebhookPayload(
  body: string,
  signature: string,
  secret: string,
): Promise<{ ok: true; payload: BankWebhookPayload } | { ok: false; reason: "invalid_signature" }> {
  const expected = await hmac(secret, body);
  if (!signature || signature !== expected) return { ok: false, reason: "invalid_signature" };
  const payload = JSON.parse(unb64url(body)) as BankWebhookPayload;
  if (!payload?.eventId || !payload?.companyId) return { ok: false, reason: "invalid_signature" };
  return { ok: true, payload };
}

export function encodeWebhookBody(payload: BankWebhookPayload): string {
  return b64url(JSON.stringify(payload));
}

// --- outbox (same-transaction model) ---
export type OutboxEvent = {
  id: string; // durable event ID
  companyId: string;
  kind: string;
  payload: unknown;
  createdAt: string;
  handledAt?: string;
};

export class OutboxStore {
  readonly outbox = new Map<string, OutboxEvent>();
  readonly handled = new Set<string>(); // consumer accept-once
  readonly changes: Array<{ companyId: string; change: string; outboxEventId: string }> = [];

  /**
   * Write business change + outbox row in the same "transaction".
   * If either fails, neither is committed (atomic in this local model).
   */
  writeChangeAndOutbox(tx: { companyId: string; change: string; event: OutboxEvent }) {
    if (this.outbox.has(tx.event.id)) {
      // idempotent: outbox row already exists for this event id
      return { written: false as const, duplicate: true as const };
    }
    // atomic: record change and outbox together
    this.changes.push({ companyId: tx.companyId, change: tx.change, outboxEventId: tx.event.id });
    this.outbox.set(tx.event.id, { ...tx.event });
    return { written: true as const, duplicate: false as const };
  }

  markHandled(eventId: string) {
    if (this.handled.has(eventId)) return false;
    this.handled.add(eventId);
    const ev = this.outbox.get(eventId);
    if (ev) ev.handledAt = ev.handledAt ?? "handled";
    return true;
  }

  isHandled(eventId: string) {
    return this.handled.has(eventId);
  }
}

export type WebhookResult =
  | { accepted: true; duplicate: false; companyId: string; eventId: string }
  | { accepted: false; duplicate: true; companyId: string; eventId: string; reason: "duplicate_event" }
  | { accepted: false; duplicate: false; companyId: null; eventId: null; reason: "invalid_signature" }
  | { accepted: false; duplicate: false; companyId: string; eventId: string; reason: "cross_tenant" };

export async function receiveSignedBankWebhook(
  store: OutboxStore,
  input: {
    // untrusted transport fields (may be spoofed)
    claimedCompanyId?: string;
    body: string;
    signature: string;
    secret: string;
  },
): Promise<WebhookResult & { acceptedCount: number; signatureValid: boolean }> {
  // 1) VERIFY SIGNATURE BEFORE ANYTHING
  const verified = await verifyWebhookPayload(input.body, input.signature, input.secret);
  if (!verified.ok) {
    return { accepted: false, duplicate: false, companyId: null, eventId: null, reason: "invalid_signature", acceptedCount: 0, signatureValid: false };
  }
  const payload = verified.payload;

  // 2) company from verified payload/signature context ONLY
  if (input.claimedCompanyId && input.claimedCompanyId !== payload.companyId) {
    return { accepted: false, duplicate: false, companyId: payload.companyId, eventId: payload.eventId, reason: "cross_tenant", acceptedCount: store.isHandled(payload.eventId) ? 1 : 0, signatureValid: true };
  }

  // 3) accept once (durable event ID)
  if (store.isHandled(payload.eventId) || store.outbox.has(payload.eventId)) {
    // already accepted/handled
    return { accepted: false, duplicate: true, companyId: payload.companyId, eventId: payload.eventId, reason: "duplicate_event", acceptedCount: 1, signatureValid: true };
  }

  // 4) same-transaction: record change + outbox
  store.writeChangeAndOutbox({
    companyId: payload.companyId,
    change: `bank_feed:${payload.eventId}`,
    event: { id: payload.eventId, companyId: payload.companyId, kind: payload.kind, payload: payload.data, createdAt: payload.occurredAt },
  });
  // consumer accept once (idempotent handler)
  store.markHandled(payload.eventId);
  return { accepted: true, duplicate: false, companyId: payload.companyId, eventId: payload.eventId, acceptedCount: 1, signatureValid: true };
}

// Idempotent consumer: safe to call again; only handles once.
export async function consumeOutboxEventOnce(store: OutboxStore, eventId: string, handler: (ev: OutboxEvent) => Promise<void>) {
  const ev = store.outbox.get(eventId);
  if (!ev) return { handled: false, reason: "not_found" as const };
  if (store.isHandled(eventId) && ev.handledAt) {
    return { handled: false, reason: "duplicate" as const };
  }
  await handler(ev);
  store.markHandled(eventId);
  return { handled: true, reason: "ok" as const };
}
