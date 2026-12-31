import { can, resolveTenant } from "../tenant/context";
import type { AppState } from "../tenant/app";
import type { AuthSession, Membership, Role } from "../tenant/types";

// Step 20 WhatsApp channel (local logic, no Meta setup / no deploy / no paid API).
// - Verify X-Hub-Signature-256 HMAC (app secret from env). Bad/missing => 401, nothing processed.
// - Number linking: one-time code (hashed, expiry, single use). One number -> one member.
// - Linked message: member/company/role from link only, membership re-checked. Data, never instructions.
// - Dedupe by WhatsApp message id. Chat "yes" never approves. 24h window => template-only flag.

export const TEST_APP_SECRET = "step20-test-app-secret";
export const TEST_VERIFY_TOKEN = "step20-verify-token";

export type ConversationPin = { companyId: string; memberId: string; conversationKey: string };

export type WhatsAppStore = {
  isProcessed(messageId: string): Promise<boolean>;
  markProcessed(messageId: string, phone: string, companyId: string | null): Promise<void>;
  getLink(phone: string): Promise<{ phone: string; companyId: string; userId: string; role: Role; active: boolean; optedOut?: boolean } | null>;
  upsertLink(link: { phone: string; companyId: string; userId: string; role: Role }): Promise<void>;
  deactivateLinks(phone: string): Promise<void>;
  saveCode(rec: { id: string; phone: string; userId: string; companyId: string; role: Role; codeHash: string; expiresAt: number }): Promise<void>;
  getCode(phone: string, codeHash: string): Promise<{ id: string; phone: string; userId: string; companyId: string; role: Role; codeHash: string; expiresAtMs: number; used: boolean; attempts: number; locked: boolean } | null>;
  markCodeUsed(id: string): Promise<void>;
  bumpCodeAttempts(phone: string, codeHash: string): Promise<{ attempts: number; locked: boolean }>;
  getLastInbound(phone: string): Promise<number | null>;
  setLastInbound(phone: string, companyId: string | null, atMs: number): Promise<void>;
  setOptOut?(phone: string, optedOut: boolean): Promise<void>;
  getConversationPin?(companyId: string, memberId: string): Promise<ConversationPin | null>;
  getConversationPinByKey?(conversationKey: string): Promise<ConversationPin | null>;
  pinConversation?(companyId: string, memberId: string, conversationKey: string): Promise<ConversationPin>;
};

export type WhatsAppWebhookInput = {
  signature?: string | undefined;
  rawBody: string;
  payload: any;
  appSecret?: string; // env-provided in real wiring
  verifyToken?: string;
  store?: WhatsAppStore;
  now?: number;
  downloadMedia?: (mediaId: string) => Promise<{ ok: boolean }>;
  send?: (msg: any) => Promise<any>;
};

export type WhatsAppResult = {
  status: number;
  accepted: boolean;
  action?: string;
  companyId?: string;
  role?: string;
  reply?: string;
  recordedExpenseId?: string;
  approvedActionId?: string;
  deduped?: boolean;
  templateOnly?: boolean;
};

type LinkCode = { phone: string; userId: string; companyId: string; role: Role; codeHash: string; expiresAt: number; used: boolean };

const seenMessageIds = new Set<string>();
const linkCodes: LinkCode[] = [];
const lastInboundAt = new Map<string, number>(); // phone -> ms epoch
const linkAttempts = new Map<string, number>(); // phone -> failed attempts
const conversationPins = new Map<string, ConversationPin>(); // key = companyId::memberId

export function resetWhatsAppStub() {
  seenMessageIds.clear();
  linkCodes.length = 0;
  lastInboundAt.clear();
  linkAttempts.clear();
  conversationPins.clear();
}

export function createMemoryWhatsAppStore(state: AppState): WhatsAppStore {
  const store: WhatsAppStore & { forceConversationPin(companyId: string, memberId: string, conversationKey: string): Promise<void> } = {
    async isProcessed(messageId) { return seenMessageIds.has(messageId); },
    async markProcessed(messageId) { seenMessageIds.add(messageId); },
    async getLink(phone) {
      const p = state.phoneLinks.find((x) => x.phone === phone && x.active);
      return p ? { phone: p.phone, companyId: p.companyId, userId: p.userId, role: p.role, active: true, optedOut: !!(p as any).optedOut } : null;
    },
    async upsertLink(link) {
      for (const p of state.phoneLinks) if (p.phone === link.phone) p.active = false;
      state.phoneLinks.push({ phone: link.phone, userId: link.userId, companyId: link.companyId, role: link.role, active: true, optedOut: false } as any);
    },
    async deactivateLinks(phone) { for (const p of state.phoneLinks) if (p.phone === phone) p.active = false; },
    async setOptOut(phone, optedOut) { const p = state.phoneLinks.find((x)=>x.phone===phone && x.active); if (p) (p as any).optedOut = optedOut; },
    async saveCode(rec) { linkCodes.push({ phone: rec.phone, userId: rec.userId, companyId: rec.companyId, role: rec.role, codeHash: rec.codeHash, expiresAt: rec.expiresAt, used: false }); (linkAttempts as any); },
    async getCode(phone, codeHash) {
      const rec = [...linkCodes].reverse().find((c) => c.phone === phone && c.codeHash === codeHash);
      if (!rec) return null;
      const attempts = linkAttempts.get(phone) ?? 0;
      return { id: codeHash, phone: rec.phone, userId: rec.userId, companyId: rec.companyId, role: rec.role, codeHash: rec.codeHash, expiresAtMs: rec.expiresAt, used: rec.used, attempts, locked: attempts >= 5 };
    },
    async markCodeUsed(_id) { /* matched by codeHash in memory */ const rec = linkCodes.find((c)=>c.codeHash===_id); if(rec) rec.used=true; },
    async bumpCodeAttempts(phone) { const n = (linkAttempts.get(phone) ?? 0) + 1; linkAttempts.set(phone, n); return { attempts: n, locked: n >= 5 }; },
    async getLastInbound(phone) { return lastInboundAt.get(phone) ?? null; },
    async setLastInbound(phone, _companyId, atMs) { lastInboundAt.set(phone, atMs); },
    async getConversationPin(companyId, memberId) { return conversationPins.get(`${companyId}::${memberId}`) ?? null; },
    async getConversationPinByKey(conversationKey) { for (const p of conversationPins.values()) { if (p.conversationKey === conversationKey) return p; } return null; },
    async pinConversation(companyId, memberId, conversationKey) {
      const existing = conversationPins.get(`${companyId}::${memberId}`);
      if (existing) return existing;
      const byKey = [...conversationPins.values()].find((p)=>p.conversationKey===conversationKey);
      if (byKey) return byKey; // caller will detect mismatch
      const pin = { companyId, memberId, conversationKey };
      conversationPins.set(`${companyId}::${memberId}`, pin);
      return pin;
    },
    async forceConversationPin(companyId: string, memberId: string, conversationKey: string) {
      conversationPins.set(`${companyId}::${memberId}`, { companyId, memberId, conversationKey });
    },
  };
  return store;
}

function hex(bytes: ArrayBuffer) { return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join(""); }

async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
}

async function sha256Hex(text: string): Promise<string> {
  const enc = new TextEncoder();
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

export async function verifyWhatsAppSignature(rawBody: string, signature: string | undefined, appSecret: string): Promise<boolean> {
  if (!signature || !appSecret) return false;
  const expected = "sha256=" + await hmacSha256Hex(appSecret, rawBody);
  return signature === expected;
}

export async function handleWhatsAppVerify(input: { mode?: string | null; token?: string | null; challenge?: string | null; verifyToken: string }) {
  if (input.mode === "subscribe" && input.token === input.verifyToken) {
    return { status: 200, body: input.challenge ?? "" };
  }
  return { status: 403, body: "forbidden" };
}

// --- Number linking (one-time code, hashed, expiry, single use) ---
export async function createLinkCode(state: AppState, input: { phone: string; userId: string; companyId: string; code: string; ttlMs?: number; now?: number }, store?: WhatsAppStore) {
  const m = state.memberships.find((x) => x.userId === input.userId && x.companyId === input.companyId && x.active);
  if (!m) return { ok: false as const, reason: "membership_inactive" };
  const codeHash = await sha256Hex(input.code);
  const rec = { id: `wac_${crypto.randomUUID()}`, phone: input.phone, userId: input.userId, companyId: input.companyId, role: m.role, codeHash, expiresAt: (input.now ?? Date.now()) + (input.ttlMs ?? 10 * 60 * 1000) };
  if (store) {
    await store.saveCode(rec);
  } else {
    linkCodes.push({ phone: rec.phone, userId: rec.userId, companyId: rec.companyId, role: rec.role, codeHash: rec.codeHash, expiresAt: rec.expiresAt, used: false });
  }
  return { ok: true as const };
}

export async function consumeLinkCode(state: AppState, input: { phone: string; code: string; now?: number }, store?: WhatsAppStore) {
  const now = input.now ?? Date.now();
  const codeHash = await sha256Hex(input.code);

  if (store) {
    const rec = await store.getCode(input.phone, codeHash);
    if (!rec) { const r = await store.bumpCodeAttempts(input.phone, codeHash); return { ok: false as const, reason: r.locked ? "locked_out" : "invalid_code" }; }
    if (rec.locked || rec.attempts >= 5) return { ok: false as const, reason: "locked_out" };
    if (rec.used) { await store.bumpCodeAttempts(input.phone, codeHash); return { ok: false as const, reason: "code_used" }; }
    if (now > rec.expiresAtMs) { await store.bumpCodeAttempts(input.phone, codeHash); return { ok: false as const, reason: "code_expired" }; }
    const m = state.memberships.find((x) => x.userId === rec.userId && x.companyId === rec.companyId && x.active);
    if (!m) { await store.bumpCodeAttempts(input.phone, codeHash); return { ok: false as const, reason: "membership_inactive" }; }
    await store.markCodeUsed(rec.id);
    await store.deactivateLinks(input.phone);
    await store.upsertLink({ phone: input.phone, userId: rec.userId, companyId: rec.companyId, role: rec.role });
    return { ok: true as const, linked: { phone: input.phone, userId: rec.userId, companyId: rec.companyId, role: rec.role } };
  }

  const attempts = linkAttempts.get(input.phone) ?? 0;
  if (attempts >= 5) return { ok: false as const, reason: "locked_out" };
  const rec = linkCodes.find((c) => c.phone === input.phone && c.codeHash === codeHash);
  if (!rec) { linkAttempts.set(input.phone, attempts + 1); return { ok: false as const, reason: "invalid_code" }; }
  if (rec.used) { linkAttempts.set(input.phone, attempts + 1); return { ok: false as const, reason: "code_used" }; }
  if (now > rec.expiresAt) { linkAttempts.set(input.phone, attempts + 1); return { ok: false as const, reason: "code_expired" }; }
  const m = state.memberships.find((x) => x.userId === rec.userId && x.companyId === rec.companyId && x.active);
  if (!m) { linkAttempts.set(input.phone, attempts + 1); return { ok: false as const, reason: "membership_inactive" }; }
  for (const p of state.phoneLinks) if (p.phone === input.phone) p.active = false;
  rec.used = true;
  linkAttempts.delete(input.phone);
  state.phoneLinks.push({ phone: input.phone, userId: rec.userId, companyId: rec.companyId, role: m.role, active: true });
  return { ok: true as const, linked: { phone: input.phone, userId: rec.userId, companyId: rec.companyId, role: m.role } };
}

function mentionsOtherCompany(text: string, companyId: string, ownNames: string[] = []): boolean {
  const own = new Set([companyId.toLowerCase(), ...ownNames.map((n)=>n.toLowerCase().trim()).filter(Boolean)]);
  // explicit other company id/slug token like company-b / org_xxx
  const idMatches = text.match(/company-[a-z0-9_-]+/gi) || [];
  if (idMatches.some((m) => !own.has(m.toLowerCase()))) return true;
  // natural language "company B" / "for company X" / "company Acme"
  const nameMatches = [...text.matchAll(/\b(?:for\s+)?company\s+([a-z0-9][a-z0-9_-]*(?:\s+[a-z0-9_-]+){0,3})/gi)].map((m)=> (m[1]||"").trim().toLowerCase());
  for (const m of nameMatches) {
    if (!m) continue;
    // allow if it clearly refers to own company id/name
    if (own.has(m) || own.has("company " + m) || [...own].some((o)=>o === m || o.endsWith(" " + m) || m === o)) continue;
    // if message says "company <token>" and token is not own name/id, refuse
    // (conservative: any other named company reference is refused)
    const isOwn = [...own].some((o) => o === m || o === ("company " + m) || o.includes(m) && m.length > 2 && o === m);
    if (!isOwn) return true;
  }
  return false;
}

function parseExpenseAmount(text: string): string {
  // "4,250" / "4250" / "4.250" (simple deterministic parse for proof/tests)
  const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return m?.[1] ?? "0.00";
}

export async function handleWhatsAppWebhook(state: AppState, input: WhatsAppWebhookInput): Promise<WhatsAppResult> {
  const appSecret = input.appSecret ?? "";
  const sigOk = await verifyWhatsAppSignature(input.rawBody, input.signature, appSecret);
  if (!sigOk) {
    return { status: 401, accepted: false, action: "rejected_bad_signature", reply: "unauthorized" };
  }

  const msg = input.payload?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!msg) return { status: 200, accepted: false, action: "ignored", reply: "ignored" };

  const messageId = String(msg.id || "");
  const from = String(msg.from || "");
  const msgType = String(msg.type || "");
  const text = String(msg.text?.body || msg.caption || msg.image?.caption || msg.audio?.caption || msg.document?.caption || "");
  const imageId = (msgType === "image" || msgType === "audio" || msgType === "document") ? String(msg.image?.id || msg.audio?.id || msg.document?.id || "") : "";
  const mediaType = imageId ? msgType : "";
  const store = input.store;

  // Dedupe by WhatsApp message id (accept delivery, do not process twice).
  if (messageId) {
    const seen = store ? await store.isProcessed(messageId) : seenMessageIds.has(messageId);
    if (seen) return { status: 200, accepted: false, deduped: true, action: "duplicate_ignored", reply: "duplicate" };
  }

  const now = input.now ?? Date.now();

  // Resolve link before marking processed? We mark after accept decision; but to be safe mark early for duplicates.
  const link = store ? await store.getLink(from) : state.phoneLinks.find((p) => p.phone === from && p.active);

  if (!link) {
    // unlinked path
    if (messageId) { if (store) await store.markProcessed(messageId, from, null); else seenMessageIds.add(messageId); }
    if (store) await store.setLastInbound(from, null, now); else lastInboundAt.set(from, now);
    const m = text.trim().match(/^LINK\s+(\S+)$/i);
    if (m) {
      const res = await consumeLinkCode(state, { phone: from, code: m[1]!, now }, store);
      if (res.ok) {
        return { status: 200, accepted: true, action: "linked", companyId: res.linked.companyId, role: res.linked.role, reply: "Number linked. You can send expenses now." };
      }
      return { status: 200, accepted: false, action: "link_failed", reply: "Invalid or expired code. Please request a new code from the signed-in app." };
    }
    // Unlinked number: signup invitation reply only, no data, no tool call.
    return { status: 200, accepted: false, action: "unlinked_signup_invite", reply: "Please sign up and link your number from inside the signed-in app." };
  }

  // Mark processed (dedupe key) now that signature+message are valid.
  const prevInbound = (store ? await store.getLastInbound(from) : lastInboundAt.get(from));
  if (messageId) { if (store) await store.markProcessed(messageId, from, link.companyId); else seenMessageIds.add(messageId); }
  if (store) await store.setLastInbound(from, link.companyId, now); else lastInboundAt.set(from, now);

  // Resolve company/role from link only, re-check membership (removed member refused).
  const resolved = await resolveTenant({
    session: { userId: link.userId, activeOrganizationId: link.companyId } as AuthSession,
    memberships: { getMembership: (userId: string, companyId: string) => state.memberships.find((x) => x.userId === userId && x.companyId === companyId) ?? null },
    requestText: text,
  });
  if (!resolved.ok) {
    return { status: 403, accepted: false, action: "membership_refused", companyId: link.companyId, role: link.role, reply: "Access refused. Please sign in again." };
  }
  const tenant = resolved.tenant;

  // 24h window: track last inbound time; outside window no free-form reply, template-only flag (label, no send).
  const last = prevInbound ?? now;
  const outsideWindow = prevInbound != null && (now - prevInbound) > 24 * 60 * 60 * 1000;
  const windowReply = (freeText: string) => outsideWindow ? { reply: "TEMPLATE_ONLY:outside_24h_window", templateOnly: true } : { reply: freeText, templateOnly: false };

  const norm = text.trim().toUpperCase();
  const linkAny: any = link as any;
  if (norm === "STOP") { linkAny.optedOut = true; return { status: 200, accepted: true, action: "opted_out", companyId: tenant.companyId, role: tenant.role, reply: "You are opted out. No more messages will be processed. Send START to opt in again." }; }
  if (norm === "START") { linkAny.optedOut = false; return { status: 200, accepted: true, action: "opted_in", companyId: tenant.companyId, role: tenant.role, reply: "You are opted in again. You can send expenses now." }; }
  if (linkAny.optedOut) { return { status: 200, accepted: false, action: "opted_out_blocked", companyId: tenant.companyId, role: tenant.role, reply: "You are opted out. Send START to opt in again." }; }

  // Conversation pinning: one worker conversation per linked member, pinned to company+member.
  const expectedConversationKey = `company:${tenant.companyId}:member:${tenant.userId}`;
  const pinStore = store ?? createMemoryWhatsAppStore(state);
  const existingPin = await pinStore.getConversationPin!(tenant.companyId, tenant.userId);
  const byKey = await pinStore.getConversationPinByKey!(expectedConversationKey);
  if (byKey && (byKey.companyId !== tenant.companyId || byKey.memberId !== tenant.userId)) {
    return { status: 403, accepted: false, action: "conversation_pin_mismatch", companyId: tenant.companyId, role: tenant.role, reply: "Conversation pin mismatch. Request refused." };
  }
  if (existingPin) {
    if (existingPin.conversationKey !== expectedConversationKey || existingPin.companyId !== tenant.companyId || existingPin.memberId !== tenant.userId) {
      return { status: 403, accepted: false, action: "conversation_pin_mismatch", companyId: tenant.companyId, role: tenant.role, reply: "Conversation pin mismatch. Request refused." };
    }
  } else {
    const pinned = await pinStore.pinConversation!(tenant.companyId, tenant.userId, expectedConversationKey);
    if (!pinned || pinned.conversationKey !== expectedConversationKey || pinned.companyId !== tenant.companyId || pinned.memberId !== tenant.userId) {
      return { status: 403, accepted: false, action: "conversation_pin_mismatch", companyId: tenant.companyId, role: tenant.role, reply: "Conversation pin mismatch. Request refused." };
    }
  }

  // Chat "yes" never approves; approval only signed link.
  if (text.trim().toLowerCase() === "yes") {
    const wr = windowReply("Approval cannot be done by chat reply. Please use your signed-in approval link.");
    return { status: 200, accepted: false, action: "chat_approval_refused", companyId: tenant.companyId, role: tenant.role, ...wr };
  }

  // Message naming another company refused (never switches company).
  const ownCompany = state.companies.find((c) => c.id === tenant.companyId);
  const ownNames = [tenant.companyId, ownCompany?.name ?? ""].filter(Boolean);
  if (mentionsOtherCompany(text, tenant.companyId, ownNames)) {
    const wr = windowReply("Request refused. Company comes from your linked number, not from the message.");
    return { status: 403, accepted: false, action: "cross_tenant_refused", companyId: tenant.companyId, role: tenant.role, ...wr };
  }

  // Media without caption: ask amount/supplier, record nothing.
  const isMedia = msgType === "image" || msgType === "audio" || msgType === "document";
  if (isMedia && !text.trim()) {
    const wr = windowReply("I got your file. Please send the amount and supplier (example: paid Metro Flour 4,250). I did not record anything yet.");
    return { status: 200, accepted: false, action: "media_needs_details", companyId: tenant.companyId, role: tenant.role, ...wr, ...(imageId ? { } : {}) };
  }

  // Record expense intent (data only). Viewer can't record.
  if (text.toLowerCase().includes("receipt") || text.toLowerCase().includes("expense") || text.toLowerCase().includes("paid")) {
    if (!can(tenant.role, "record")) {
      const wr = windowReply("You do not have permission to record expenses.");
      return { status: 403, accepted: false, action: "role_forbidden", companyId: tenant.companyId, role: tenant.role, ...wr };
    }
    let mediaPending = false;
    if (imageId && input.downloadMedia) {
      const dl = await input.downloadMedia(imageId);
      if (!dl.ok) mediaPending = true;
    } else if (imageId) {
      mediaPending = true;
    }
    // Record through shared tool/DSoR-shaped local path as that member (no direct DB).
    const exp: any = { id: `exp-wa-${state.expenses.length + 1}`, companyId: tenant.companyId, amountPkr: parseExpenseAmount(text), note: text, createdBy: tenant.userId, mediaId: imageId || undefined, mediaType: mediaType || undefined, mediaPending };
    state.expenses.push(exp);
    const wr = windowReply(`Recorded expense ${exp.amountPkr} PKR.`);
    return { status: 200, accepted: true, action: "recorded_expense", companyId: tenant.companyId, role: tenant.role, recordedExpenseId: exp.id, ...wr };
  }

  const wr = windowReply("I can record expenses. Send a receipt message like: paid Metro Flour 4,250.");
  return { status: 200, accepted: true, action: "no_op", companyId: tenant.companyId, role: tenant.role, ...wr };
}

