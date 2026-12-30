import { evidenceKey, type EvidenceObject, type EvidenceStore } from "./evidence";

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class FakeEvidenceStore implements EvidenceStore {
  objects = new Map<string, EvidenceObject & { bytes: Uint8Array }>();
  async put(input: { companyId: string; evidenceId: string; bytes: Uint8Array; contentType: string }): Promise<EvidenceObject> {
    const r2Key = evidenceKey(input.companyId, input.evidenceId);
    const obj = { companyId: input.companyId, evidenceId: input.evidenceId, sha256: await sha256Hex(input.bytes), contentType: input.contentType, sizeBytes: input.bytes.byteLength, r2Key, bytes: input.bytes };
    this.objects.set(r2Key, obj);
    const { bytes: _bytes, ...meta } = obj;
    return meta;
  }
  async getSignedUrl(input: { companyId: string; evidenceId: string; expiresInSeconds: number }): Promise<string> {
    const r2Key = evidenceKey(input.companyId, input.evidenceId);
    if (!this.objects.has(r2Key)) throw new Error("evidence_not_found");
    const exp = Math.floor(Date.now() / 1000) + input.expiresInSeconds;
    return `https://fake-r2.local/${r2Key}?exp=${exp}&sig=fake`; // signed URL expiry design
  }
}
