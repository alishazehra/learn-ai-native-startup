export type EvidenceObject = { companyId: string; evidenceId: string; sha256: string; contentType: string; sizeBytes: number; r2Key: string };

export interface EvidenceStore {
  put(input: { companyId: string; evidenceId: string; bytes: Uint8Array; contentType: string }): Promise<EvidenceObject>;
  getSignedUrl(input: { companyId: string; evidenceId: string; expiresInSeconds: number }): Promise<string>;
}

export function evidenceKey(companyId: string, evidenceId: string) {
  return `${companyId}/${evidenceId}`; // R2 key design: companyId/evidenceId
}
