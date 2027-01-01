import { DurableObject } from "cloudflare:workers";

type DraftPayload = { month: string; draft: Record<string, unknown>; updatedAt: string; orgId: string; userId: string };

export class ReviewDraftDO extends DurableObject {
  async saveDraft(payload: DraftPayload): Promise<{ ok: true; durableObjectName: string; updatedAt: string }> {
    const key = `draft:${payload.month}`;
    const updatedAt = payload.updatedAt || new Date().toISOString();
    await (this.ctx.storage as any).put(key, { ...payload, updatedAt });
    return { ok: true, durableObjectName: `org:${payload.orgId}:user:${payload.userId}`, updatedAt };
  }

  async getDraft(month: string): Promise<DraftPayload | null> {
    const key = `draft:${month}`;
    return ((await (this.ctx.storage as any).get(key)) as DraftPayload | undefined) ?? null;
  }
}
