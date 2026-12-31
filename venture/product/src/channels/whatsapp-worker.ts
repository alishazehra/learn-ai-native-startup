import { verifyWhatsAppSignature, handleWhatsAppVerify } from "./whatsapp";
import { PgWhatsAppStore } from "./whatsapp-pg-store";
import { PgMembershipStore, setTenantContext } from "../tenant/pg-membership-store";
import { can } from "../tenant/context";
import { buildReply, createGraphWhatsAppSender, type SendWhatsApp } from "./whatsapp-outbound";
import { createGraphMediaDownloader, type DownloadMedia } from "./whatsapp-media";

type Pool = { query: (text: string, params?: any[]) => Promise<{ rows: any[] }>; connect: () => Promise<any>; end: () => Promise<void> };

function json(body: unknown, status = 200) { return Response.json(body as any, { status }); }

function mentionsOtherCompany(text: string, companyId: string, ownNames: string[] = []): boolean {
  const own = new Set([companyId.toLowerCase(), ...ownNames.map((n)=>n.toLowerCase().trim()).filter(Boolean)]);
  const idMatches = text.match(/company-[a-z0-9_-]+/gi) || [];
  if (idMatches.some((m) => !own.has(m.toLowerCase()))) return true;
  const nameMatches = [...text.matchAll(/\b(?:for\s+)?company\s+([a-z0-9][a-z0-9_-]*(?:\s+[a-z0-9_-]+){0,3})/gi)].map((m)=> (m[1]||"").trim().toLowerCase());
  for (const m of nameMatches) {
    if (!m) continue;
    const isOwn = [...own].some((o) => o === m || o === ("company " + m) || (m.length > 3 && o.toLowerCase().includes(m)));
    if (!isOwn) return true;
  }
  return false;
}
function parseExpenseAmount(text: string): string {
  const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
  return m?.[1] ?? "0.00";
}
async function sha256Hex(text: string): Promise<string> {
  const enc = new TextEncoder();
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function withTx<T>(pool: any, fn: (client: any) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try { await client.query("begin"); const r = await fn(client); await client.query("commit"); return r; }
  catch (e) { await client.query("rollback").catch(() => {}); throw e; }
  finally { client.release(); }
}

export async function handleWhatsAppRoute(req: Request, env: any, opts?: { send?: SendWhatsApp; downloadMedia?: DownloadMedia }): Promise<Response | null> {
  const url = new URL(req.url);
  if (url.pathname !== "/channels/whatsapp") return null;

  if (req.method === "GET") {
    const res = await handleWhatsAppVerify({
      mode: url.searchParams.get("hub.mode"),
      token: url.searchParams.get("hub.verify_token"),
      challenge: url.searchParams.get("hub.challenge"),
      verifyToken: String(env.WHATSAPP_VERIFY_TOKEN || ""),
    });
    return new Response(res.body, { status: res.status });
  }

  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256") ?? undefined;
  const secret = String(env.WHATSAPP_APP_SECRET || "");
  const ok = await verifyWhatsAppSignature(rawBody, signature, secret);
  if (!ok) return json({ ok: false, action: "rejected_bad_signature" }, 401);

  let payload: any = {};
  try { payload = JSON.parse(rawBody); } catch { payload = {}; }
  const msg = payload?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!msg) return json({ ok: true, accepted: false, action: "ignored" }, 200);

  const pg = await import("pg");
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL }) as unknown as Pool;
  const store = new PgWhatsAppStore(pool as any);
  const memberships = new PgMembershipStore(async (text, params = []) => (pool as any).query(text, params));
  const send = opts?.send ?? ((env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID)
    ? createGraphWhatsAppSender({ token: String(env.WHATSAPP_ACCESS_TOKEN), phoneNumberId: String(env.WHATSAPP_PHONE_NUMBER_ID) })
    : undefined);
  const captureOutbound = !send; // no real send configured => capture payload only
  const downloadMedia = opts?.downloadMedia ?? (env.WHATSAPP_ACCESS_TOKEN
    ? createGraphMediaDownloader({ token: String(env.WHATSAPP_ACCESS_TOKEN) })
    : undefined);

  try {
    const messageId = String(msg.id || "");
    const from = String(msg.from || "");
    const msgType = String(msg.type || "");
    const text = String(msg.text?.body || msg.image?.caption || msg.audio?.caption || msg.document?.caption || msg.caption || "");
    const mediaId =
      msgType === "image" ? String(msg.image?.id || "") :
      msgType === "audio" ? String(msg.audio?.id || "") :
      msgType === "document" ? String(msg.document?.id || "") : "";
    const mediaType = mediaId ? msgType : "";
    const now = Date.now();

    // STOP/START opt-out controls (linked numbers). Checked early.
    const upper = text.trim().toUpperCase();
    if (upper === "STOP" || upper === "START") {
      // handle after link lookup below
    }

    if (messageId && await store.isProcessed(messageId)) {
      return json({ ok: true, accepted: false, deduped: true, action: "duplicate_ignored" }, 200);
    }

    const link = await store.getLink(from);
    if (!link) {
      // LINK <code> flow (durable)
      const m = text.trim().match(/^LINK\s+(\S+)$/i);
      if (m) {
        const code = m[1]!;
        const codeHash = await sha256Hex(code);
        const rec = await store.getCode(from, codeHash);
        if (!rec) { await store.bumpCodeAttempts(from, codeHash); if (messageId) await store.markProcessed(messageId, from, null); await store.setLastInbound(from, null, now); return json({ ok: true, accepted: false, action: "link_failed", reason: "invalid_code" }, 200); }
        if (rec.locked || rec.attempts >= 5) { if (messageId) await store.markProcessed(messageId, from, null); return json({ ok: true, accepted: false, action: "link_failed", reason: "locked_out" }, 200); }
        if (rec.used) { await store.bumpCodeAttempts(from, codeHash); if (messageId) await store.markProcessed(messageId, from, null); return json({ ok: true, accepted: false, action: "link_failed", reason: "code_used" }, 200); }
        if (now > rec.expiresAtMs) { await store.bumpCodeAttempts(from, codeHash); if (messageId) await store.markProcessed(messageId, from, null); return json({ ok: true, accepted: false, action: "link_failed", reason: "code_expired" }, 200); }
        const mem = await memberships.getMembership(rec.userId, rec.companyId);
        if (!mem || !mem.active) { await store.bumpCodeAttempts(from, codeHash); if (messageId) await store.markProcessed(messageId, from, null); return json({ ok: true, accepted: false, action: "link_failed", reason: "membership_inactive" }, 200); }
        await store.markCodeUsed(rec.id);
        await store.deactivateLinks(from);
        await store.upsertLink({ phone: from, userId: rec.userId, companyId: rec.companyId, role: mem.role });
        if (messageId) await store.markProcessed(messageId, from, rec.companyId);
        await store.setLastInbound(from, rec.companyId, now);
        const reply = "Number linked. You can send expenses now.";
        const outboundMsg = buildReply({ to: from, text: reply, outsideWindow: false });
        const outbound: any = send ? await send(outboundMsg) : { captured: true, payload: outboundMsg };
        return json({ ok: true, accepted: true, action: "linked", companyId: rec.companyId, reply, outbound }, 200);
      }

      if (messageId) await store.markProcessed(messageId, from, null);
      await store.setLastInbound(from, null, now);
      const reply = "Please sign up and link your number from inside the signed-in app.";
      const outboundMsg = buildReply({ to: from, text: reply, outsideWindow: false });
      const outbound: any = send ? await send(outboundMsg) : { captured: true, payload: outboundMsg };
      return json({ ok: true, accepted: false, action: "unlinked_signup_invite", reply, outbound }, 200);
    }

    // mark dedupe before side effects
    if (messageId) await store.markProcessed(messageId, from, link.companyId);
    const prevInbound = await store.getLastInbound(from);
    await store.setLastInbound(from, link.companyId, now);

    // membership re-check (removed member refused)
    const m = await memberships.getMembership(link.userId, link.companyId);
    if (!m || !m.active) {
      return json({ ok: false, accepted: false, action: "membership_refused", companyId: link.companyId }, 403);
    }

    const outsideWindow = prevInbound != null && (now - prevInbound) > 24 * 60 * 60 * 1000;
    const windowReply = (reply: string) => outsideWindow ? { reply: "TEMPLATE_ONLY:outside_24h_window", templateOnly: true } : { reply, templateOnly: false };

    const sendReply = async (textReply: string) => {
      const msg = buildReply({ to: from, text: textReply, outsideWindow, templateName: "ledger_desk_update" });
      if (send) return await send(msg);
      return { captured: true, payload: msg };
    };

    // Opt-out / opt-in
    const norm = text.trim().toUpperCase();
    if (norm === "STOP") {
      await (store as any).setOptOut?.(from, true);
      await (pool as any).query("update whatsapp_links set opted_out_at=now() where phone=$1 and active=true", [from]).catch(()=>{});
      const reply = "You are opted out. No more messages will be processed. Send START to opt in again.";
      const outboundMsg = buildReply({ to: from, text: reply, outsideWindow: false });
      const outbound: any = send ? await send(outboundMsg) : { captured: true, payload: outboundMsg };
      return json({ ok: true, accepted: true, action: "opted_out", companyId: link.companyId, reply, outbound }, 200);
    }
    if (norm === "START") {
      await (store as any).setOptOut?.(from, false);
      await (pool as any).query("update whatsapp_links set opted_out_at=null, opt_in_at=now(), opt_in_source='whatsapp_start' where phone=$1 and active=true", [from]).catch(()=>{});
      const reply = "You are opted in again. You can send expenses now.";
      const outboundMsg = buildReply({ to: from, text: reply, outsideWindow: false });
      const outbound: any = send ? await send(outboundMsg) : { captured: true, payload: outboundMsg };
      return json({ ok: true, accepted: true, action: "opted_in", companyId: link.companyId, reply, outbound }, 200);
    }
    const optedOut = !!(link as any).optedOut || !!(await (pool as any).query("select opted_out_at from whatsapp_links where phone=$1 and active=true limit 1",[from]).then((r:any)=>r.rows?.[0]?.opted_out_at).catch(()=>null));
    if (optedOut) {
      return json({ ok: true, accepted: false, action: "opted_out_blocked", companyId: link.companyId, reply: "You are opted out. Send START to opt in again." }, 200);
    }

    // Conversation pinning: one worker conversation per linked member, pinned to company+member.
    const expectedConversationKey = `company:${link.companyId}:member:${link.userId}`;
    if (store.getConversationPin && store.pinConversation && store.getConversationPinByKey) {
      const existingPin = await store.getConversationPin(link.companyId, link.userId);
      const byKey = await store.getConversationPinByKey(expectedConversationKey);
      if (byKey && (byKey.companyId !== link.companyId || byKey.memberId !== link.userId)) {
        return json({ ok: false, accepted: false, action: "conversation_pin_mismatch", companyId: link.companyId, reply: "Conversation pin mismatch. Request refused." }, 403);
      }
      if (existingPin) {
        if (existingPin.conversationKey !== expectedConversationKey || existingPin.companyId !== link.companyId || existingPin.memberId !== link.userId) {
          return json({ ok: false, accepted: false, action: "conversation_pin_mismatch", companyId: link.companyId, reply: "Conversation pin mismatch. Request refused." }, 403);
        }
      } else {
        const pinned = await store.pinConversation(link.companyId, link.userId, expectedConversationKey);
        if (!pinned || pinned.conversationKey !== expectedConversationKey || pinned.companyId !== link.companyId || pinned.memberId !== link.userId) {
          return json({ ok: false, accepted: false, action: "conversation_pin_mismatch", companyId: link.companyId, reply: "Conversation pin mismatch. Request refused." }, 403);
        }
      }
    }

    if (text.trim().toLowerCase() === "yes") {
      const wr = windowReply("Approval cannot be done by chat reply. Please use your signed-in approval link.");
      return json({ ok: true, accepted: false, action: "chat_approval_refused", companyId: link.companyId, ...wr, outbound: await sendReply(wr.reply) }, 200);
    }
    const orgRes = await (pool as any).query('select id, name, slug from "organization" where id=$1 limit 1', [link.companyId]).catch(() => ({ rows: [] }));
    const org = orgRes.rows?.[0];
    const ownNames = [link.companyId, org?.name ?? "", org?.slug ?? ""].filter(Boolean);
    if (mentionsOtherCompany(text, link.companyId, ownNames)) {
      const wr = windowReply("Request refused. Company comes from your linked number, not from the message.");
      return json({ ok: false, accepted: false, action: "cross_tenant_refused", companyId: link.companyId, ...wr, outbound: await sendReply(wr.reply) }, 403);
    }

    // Media without caption: ask amount/supplier, record nothing. (photo/voice note/document)
    const isMedia = msgType === "image" || msgType === "audio" || msgType === "document";
    if (isMedia && !text.trim()) {
      const wr = windowReply("I got your file. Please send the amount and supplier (example: paid Metro Flour 4,250). I did not record anything yet.");
      return json({ ok: true, accepted: false, action: "media_needs_details", companyId: link.companyId, mediaType: msgType, mediaId: mediaId || null, ...wr, outbound: await sendReply(wr.reply) }, 200);
    }

    const wantsRecord = text.toLowerCase().includes("receipt") || text.toLowerCase().includes("expense") || text.toLowerCase().includes("paid");
    if (wantsRecord) {
      if (!can(m.role, "record")) {
        const wr = windowReply("You do not have permission to record expenses.");
        return json({ ok: false, accepted: false, action: "role_forbidden", companyId: link.companyId, ...wr, outbound: await sendReply(wr.reply) }, 403);
      }

      let mediaPending = false;
      if (mediaId) {
        if (downloadMedia) {
          const dl = await downloadMedia(mediaId);
          if (!dl.ok) mediaPending = true; // never block record
        } else {
          mediaPending = true;
        }
      }

      const expenseId = `exp_wa_${crypto.randomUUID()}`;
      const amount = parseExpenseAmount(text);
      await withTx(pool, async (client) => {
        await setTenantContext((t: string, p?: any[]) => client.query(t, p), link.companyId);
        await client.query(
          "insert into tenant_expenses (id, company_id, amount_pkr, note, created_by, media_id, media_pending, media_type) values ($1, current_setting('app.company_id', true), $2, $3, $4, $5, $6, $7)",
          [expenseId, amount, text, link.userId, mediaId || null, mediaPending, mediaType || null],
        );
      });
      // Handed to member worker conversation as data (recorded expense payload) with media id/type.
      const wr = windowReply(`Recorded expense ${amount} PKR.`);
      return json({ ok: true, accepted: true, action: "recorded_expense", companyId: link.companyId, recordedExpenseId: expenseId, mediaId: mediaId || null, mediaType: mediaType || null, mediaPending, ...wr, outbound: await sendReply(wr.reply) }, 200);
    }

    // Non-expense message with media: hand to member conversation as data, no tool side effect.
    if (isMedia) {
      const wr = windowReply("I got your file. If this is an expense, send it with amount and supplier (example: paid Metro Flour 4,250).");
      return json({ ok: true, accepted: false, action: "media_received", companyId: link.companyId, mediaId: mediaId || null, mediaType: mediaType || null, ...wr, outbound: await sendReply(wr.reply) }, 200);
    }

    const wr = windowReply("I can record expenses. Send a receipt message like: paid Metro Flour 4,250.");
    return json({ ok: true, accepted: true, action: "no_op", companyId: link.companyId, ...wr, outbound: await sendReply(wr.reply) }, 200);
  } finally {
    await (pool as any).end?.().catch?.(() => {});
  }
}
