export type OutboundMessage =
  | { kind: "text"; to: string; body: string }
  | { kind: "template"; to: string; name: string; language: string; components?: any[] };

export type OutboundResult = { ok: boolean; status: number; id?: string; error?: string; payload?: any };

export type SendWhatsApp = (msg: OutboundMessage) => Promise<OutboundResult>;

export function createGraphWhatsAppSender(opts: {
  token: string;
  phoneNumberId: string;
  fetchFn?: typeof fetch;
  baseUrl?: string;
}): SendWhatsApp {
  const fetchFn = opts.fetchFn ?? fetch;
  const base = opts.baseUrl ?? "https://graph.facebook.com/v21.0";
  return async (msg) => {
    const url = `${base}/${encodeURIComponent(opts.phoneNumberId)}/messages`;
    const payload = msg.kind === "text"
      ? { messaging_product: "whatsapp", to: msg.to, type: "text", text: { body: msg.body } }
      : { messaging_product: "whatsapp", to: msg.to, type: "template", template: { name: msg.name, language: { code: msg.language }, components: msg.components ?? [] } };
    const res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${opts.token}` },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let data: any = {};
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
    if (!res.ok) return { ok: false, status: res.status, error: data?.error?.message ?? text, payload };
    return { ok: true, status: res.status, id: data?.messages?.[0]?.id, payload };
  };
}

// Picks template payload when outside 24h window; otherwise free-form text.
export function buildReply(input: { to: string; text: string; outsideWindow: boolean; templateName?: string }): OutboundMessage {
  if (input.outsideWindow) {
    return { kind: "template", to: input.to, name: input.templateName ?? "ledger_desk_update", language: "en" };
  }
  return { kind: "text", to: input.to, body: input.text };
}
