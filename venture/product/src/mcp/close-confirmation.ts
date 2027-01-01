// Step 23: sealed confirmation for irreversible close actions (stateless signed requestState).
export type ApprovalConfirmationRequest = {
  companyId: string;
  userId: string;
  tool: "approve_close";
  args: { month: string; idempotency_key: string; approval_note?: string };
};

type ApprovalPayload = ApprovalConfirmationRequest & { expiresAt: string; nonce: string };

function b64urlEncode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
function stableJson(v: any): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  const keys = Object.keys(v).sort();
  return `{${keys.map((k) => JSON.stringify(k) + ":" + stableJson(v[k])).join(",")}}`;
}

// Minimal sync SHA-256/HMAC (no async subtle) so tests and execution stay simple.
function rotr(n: number, x: number) { return (x >>> n) | (x << (32 - n)); }
function sha256Bytes(msg: Uint8Array): Uint8Array {
  const K: number[] = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const l = msg.length * 8;
  const withOne = new Uint8Array(((msg.length + 9 + 63) >> 6) << 6);
  withOne.set(msg);
  withOne[msg.length] = 0x80;
  const dv = new DataView(withOne.buffer);
  dv.setUint32(withOne.length - 4, l >>> 0, false);
  dv.setUint32(withOne.length - 8, Math.floor(l / 2**32) >>> 0, false);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const w = new Array<number>(64).fill(0);
  for (let i=0;i<withOne.length;i+=64){
    for(let j=0;j<16;j++) w[j]=dv.getUint32(i+j*4,false);
    for(let j=16;j<64;j++){const s0=(rotr(7,w[j-15]!)^rotr(18,w[j-15]!)^(w[j-15]!>>>3))>>>0;const s1=(rotr(17,w[j-2]!)^rotr(19,w[j-2]!)^(w[j-2]!>>>10))>>>0;w[j]=((w[j-16]!+s0+w[j-7]!+s1)>>>0);}
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for(let j=0;j<64;j++){const S1=(rotr(6,e)^rotr(11,e)^rotr(25,e))>>>0;const ch=((e&f)^(~e&g))>>>0;const t1=((h+S1+ch+(K[j]!) + (w[j]!))>>>0);const S0=(rotr(2,a)^rotr(13,a)^rotr(22,a))>>>0;const maj=((a&b)^(a&c)^(b&c))>>>0;const t2=(S0+maj)>>>0;h=g;g=f;f=e;e=((d+t1)>>>0);d=c;c=b;b=a;a=((t1+t2)>>>0);}
    h0=(h0+a)>>>0;h1=(h1+b)>>>0;h2=(h2+c)>>>0;h3=(h3+d)>>>0;h4=(h4+e)>>>0;h5=(h5+f)>>>0;h6=(h6+g)>>>0;h7=(h7+h)>>>0;
  }
  const out=new Uint8Array(32); const odv=new DataView(out.buffer);
  [h0,h1,h2,h3,h4,h5,h6,h7].forEach((v,idx)=>odv.setUint32(idx*4,v,false));
  return out;
}
function hmacSha256(secret: string, data: string): string {
  const keyBytesRaw = new TextEncoder().encode(secret);
  const block = 64;
  let key: Uint8Array = keyBytesRaw;
  if (key.length > block) key = sha256Bytes(key);
  const ipad = new Uint8Array(block); const opad = new Uint8Array(block);
  for (let i=0;i<block;i++){ const kb = key[i] ?? 0; ipad[i]=kb ^ 0x36; opad[i]=kb ^ 0x5c; }
  const msg = new TextEncoder().encode(data);
  const inner = new Uint8Array(block + msg.length); inner.set(ipad); inner.set(msg, block);
  const innerHash = sha256Bytes(inner);
  const outer = new Uint8Array(block + innerHash.length); outer.set(opad); outer.set(innerHash, block);
  return b64urlEncode(sha256Bytes(outer));
}
function hmacVerify(secret: string, data: string, sig: string): boolean {
  const expected = hmacSha256(secret, data);
  if (expected.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

function secretFor(_payload: { companyId: string; userId: string; tool: string }) {
  // Stateless seal key. Real env: CONFIRMATION_SEAL_SECRET binding (set on staging).
  // Local/tests fallback is deterministic (no real secret committed).
  const envSecret = (globalThis as any).__CONFIRMATION_SEAL_SECRET__;
  return (typeof envSecret === "string" && envSecret.length >= 16) ? envSecret : "dev-confirmation-secret-v1";
}

export function setConfirmationSealSecret(secret: string | undefined) {
  if (typeof secret === "string" && secret.length >= 16) (globalThis as any).__CONFIRMATION_SEAL_SECRET__ = secret;
}

export function sealApprovalRequestState(input: ApprovalConfirmationRequest & { expiresAt: string }): string {
  const payload: ApprovalPayload = {
    companyId: input.companyId,
    userId: input.userId,
    tool: input.tool,
    args: { month: input.args.month, idempotency_key: input.args.idempotency_key, ...(input.args.approval_note ? { approval_note: input.args.approval_note } : {}) },
    expiresAt: input.expiresAt,
    nonce: crypto.randomUUID(),
  };
  const body = b64urlEncode(new TextEncoder().encode(stableJson(payload)));
  const sig = hmacSha256(secretFor(payload), body);
  return `${body}.${sig}`;
}

export function verifyApprovalRequestState(input: {
  requestState: string;
  companyId: string;
  userId: string;
  tool: "approve_close";
  args: { month: string; idempotency_key: string; approval_note?: string };
  nowIso?: string;
}): { ok: true } | { ok: false; code: string; reason: string } {
  const raw = String(input.requestState || "");
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return { ok: false, code: "invalid_confirmation_state", reason: "Confirmation state is invalid." };
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  let payload: ApprovalPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
  } catch {
    return { ok: false, code: "invalid_confirmation_state", reason: "Confirmation state is invalid." };
  }
  const expectedSecret = secretFor(payload);
  const validSig = hmacVerify(expectedSecret, body, sig);
  if (!validSig) return { ok: false, code: "invalid_confirmation_state", reason: "Confirmation state is invalid." };

  const now = Date.parse(input.nowIso ?? new Date().toISOString());
  const exp = Date.parse(payload.expiresAt);
  if (!Number.isFinite(exp) || now > exp) return { ok: false, code: "confirmation_expired", reason: "Confirmation expired. Start the approval again." };
  if (payload.tool !== input.tool) return { ok: false, code: "confirmation_mismatch", reason: "Confirmation was for a different action." };
  if (payload.companyId !== input.companyId) return { ok: false, code: "confirmation_mismatch", reason: "Confirmation was for a different company." };
  if (payload.userId !== input.userId) return { ok: false, code: "confirmation_mismatch", reason: "Confirmation was for a different person." };
  const a = stableJson(payload.args);
  const b = stableJson({ month: input.args.month, idempotency_key: input.args.idempotency_key, ...(input.args.approval_note ? { approval_note: input.args.approval_note } : {}) });
  if (a !== b) return { ok: false, code: "confirmation_mismatch", reason: "Confirmation was for different arguments." };
  return { ok: true };
}

export function makeConfirmationCode(requestState: string): string {
  // Deterministic short code derived from sealed state (not secret). Used for two-call fallback.
  let h = 2166136261;
  for (let i = 0; i < requestState.length; i++) { h ^= requestState.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `CONFIRM-${(h >>> 0).toString(36).toUpperCase().slice(0, 8)}`;
}
