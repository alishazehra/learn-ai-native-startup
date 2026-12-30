export type ApprovalPayload = { approvalId: string; companyId: string; action: string; expiresAt: string; nonce: string };

function b64url(s: string) { return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_"); }
function unb64url(s: string) { const b = s.replace(/-/g, "+").replace(/_/g, "/"); return atob(b + "=".repeat((4 - (b.length % 4)) % 4)); }

async function hmac(secret: string, data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return b64url(String.fromCharCode(...new Uint8Array(sig)));
}

export async function signApprovalLink(payload: ApprovalPayload, secret: string, baseUrl = "https://ledger.local/approve"): Promise<string> {
  const body = b64url(JSON.stringify(payload));
  const sig = await hmac(secret, body);
  return `${baseUrl}?p=${body}&sig=${sig}`;
}

export async function verifyApprovalLink(url: string, secret: string, nowIso: string): Promise<{ ok: true; payload: ApprovalPayload } | { ok: false; reason: "invalid"|"expired" }> {
  const u = new URL(url);
  const body = u.searchParams.get("p") || "";
  const sig = u.searchParams.get("sig") || "";
  const expected = await hmac(secret, body);
  if (!sig || sig !== expected) return { ok: false, reason: "invalid" };
  const payload = JSON.parse(unb64url(body)) as ApprovalPayload;
  if (Date.parse(payload.expiresAt) <= Date.parse(nowIso)) return { ok: false, reason: "expired" };
  return { ok: true, payload };
}
