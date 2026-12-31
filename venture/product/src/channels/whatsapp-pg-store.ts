import type { WhatsAppStore } from "./whatsapp";
import type { Role } from "../tenant/types";

type Db = { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };

export class PgWhatsAppStore implements WhatsAppStore {
  constructor(private db: Db) {}

  async isProcessed(messageId: string): Promise<boolean> {
    const r = await this.db.query("select 1 from whatsapp_processed_messages where message_id=$1 limit 1", [messageId]);
    return r.rows.length > 0;
  }

  async markProcessed(messageId: string, phone: string, companyId: string | null): Promise<void> {
    await this.db.query(
      "insert into whatsapp_processed_messages (message_id, phone, company_id) values ($1,$2,$3) on conflict (message_id) do nothing",
      [messageId, phone, companyId],
    );
  }

  async getLink(phone: string) {
    const r = await this.db.query("select phone, company_id, user_id, role, active, opted_out_at from whatsapp_links where phone=$1 and active=true limit 1", [phone]);
    const row = r.rows[0];
    if (!row) return null;
    return { phone: row.phone, companyId: row.company_id, userId: row.user_id, role: row.role as Role, active: !!row.active, optedOut: !!row.opted_out_at };
  }

  async upsertLink(link: { phone: string; companyId: string; userId: string; role: Role }): Promise<void> {
    await this.db.query("update whatsapp_links set active=false where phone=$1 and active=true", [link.phone]);
    await this.db.query(
      `insert into whatsapp_links (phone, company_id, user_id, role, active, linked_at, opt_in_at, opt_in_source, opted_out_at)
       values ($1,$2,$3,$4,true,now(),now(),'whatsapp_link_code',null)
       on conflict (phone) do update set company_id=excluded.company_id, user_id=excluded.user_id, role=excluded.role, active=true, linked_at=now(), opt_in_at=now(), opt_in_source='whatsapp_link_code', opted_out_at=null`,
      [link.phone, link.companyId, link.userId, link.role],
    );
  }

  async deactivateLinks(phone: string): Promise<void> {
    await this.db.query("update whatsapp_links set active=false where phone=$1", [phone]);
  }

  async saveCode(rec: { id: string; phone: string; userId: string; companyId: string; role: Role; codeHash: string; expiresAt: number }): Promise<void> {
    await this.db.query(
      `insert into whatsapp_link_codes (id, phone, company_id, user_id, role, code_hash, expires_at, used, attempts, locked)
       values ($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),false,0,false)`,
      [rec.id, rec.phone, rec.companyId, rec.userId, rec.role, rec.codeHash, rec.expiresAt],
    );
  }

  async getCode(phone: string, codeHash: string) {
    const a = await this.db.query("select attempts, locked from whatsapp_link_attempts where phone=$1", [phone]);
    const attempts = Number(a.rows[0]?.attempts ?? 0);
    const locked = !!a.rows[0]?.locked || attempts >= 5;
    const r = await this.db.query(
      `select id, phone, company_id, user_id, role, code_hash, expires_at, used
       from whatsapp_link_codes where phone=$1 and code_hash=$2 order by created_at desc limit 1`,
      [phone, codeHash],
    );
    const row = r.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      phone: row.phone,
      userId: row.user_id,
      companyId: row.company_id,
      role: row.role as Role,
      codeHash: row.code_hash,
      expiresAtMs: new Date(row.expires_at).getTime(),
      used: !!row.used,
      attempts,
      locked,
    };
  }

  async markCodeUsed(id: string): Promise<void> {
    await this.db.query("update whatsapp_link_codes set used=true where id=$1", [id]);
  }

  async bumpCodeAttempts(phone: string, _codeHash: string): Promise<{ attempts: number; locked: boolean }> {
    const r = await this.db.query(
      `insert into whatsapp_link_attempts (phone, attempts, locked, updated_at)
       values ($1, 1, false, now())
       on conflict (phone) do update set attempts = whatsapp_link_attempts.attempts + 1,
         locked = (whatsapp_link_attempts.attempts + 1) >= 5,
         updated_at = now()
       returning attempts, locked`,
      [phone],
    );
    const row = r.rows[0];
    return { attempts: Number(row?.attempts ?? 0), locked: !!row?.locked };
  }

  async getLastInbound(phone: string): Promise<number | null> {
    const r = await this.db.query("select last_inbound_at from whatsapp_last_inbound where phone=$1", [phone]);
    const row = r.rows[0];
    if (!row) return null;
    return new Date(row.last_inbound_at).getTime();
  }

  async setLastInbound(phone: string, companyId: string | null, atMs: number): Promise<void> {
    await this.db.query(
      `insert into whatsapp_last_inbound (phone, company_id, last_inbound_at)
       values ($1,$2,to_timestamp($3/1000.0))
       on conflict (phone) do update set company_id=excluded.company_id, last_inbound_at=excluded.last_inbound_at`,
      [phone, companyId, atMs],
    );
  }

  async setOptOut(phone: string, optedOut: boolean): Promise<void> {
    if (optedOut) {
      await this.db.query("update whatsapp_links set opted_out_at=now() where phone=$1 and active=true", [phone]);
    } else {
      await this.db.query("update whatsapp_links set opted_out_at=null, opt_in_at=now(), opt_in_source='whatsapp_start' where phone=$1 and active=true", [phone]);
    }
  }

  async getConversationPin(companyId: string, memberId: string) {
    const r = await this.db.query("select company_id, member_id, conversation_key from whatsapp_conversation_pins where company_id=$1 and member_id=$2 limit 1", [companyId, memberId]);
    const row = r.rows[0];
    return row ? { companyId: row.company_id, memberId: row.member_id, conversationKey: row.conversation_key } : null;
  }

  async getConversationPinByKey(conversationKey: string) {
    const r = await this.db.query("select company_id, member_id, conversation_key from whatsapp_conversation_pins where conversation_key=$1 limit 1", [conversationKey]);
    const row = r.rows[0];
    return row ? { companyId: row.company_id, memberId: row.member_id, conversationKey: row.conversation_key } : null;
  }

  async pinConversation(companyId: string, memberId: string, conversationKey: string) {
    await this.db.query(
      "insert into whatsapp_conversation_pins (company_id, member_id, conversation_key) values ($1,$2,$3) on conflict (company_id, member_id) do nothing",
      [companyId, memberId, conversationKey],
    );
    const r = await this.db.query("select company_id, member_id, conversation_key from whatsapp_conversation_pins where company_id=$1 and member_id=$2 limit 1", [companyId, memberId]);
    const row = r.rows[0];
    return { companyId: row.company_id, memberId: row.member_id, conversationKey: row.conversation_key };
  }
}
