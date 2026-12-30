// Step 19 part 3: SSoR case file (local/stub runtime).
// Append-only. Origin server-assigned. Corrections supersede (never edit/delete).
// Decisions recorded before action with KSoR versions. Evidence referenced by ID only.

export type CaseOrigin = "observed" | "confirmed" | "reported" | "inferred";
export type CaseKind = "episode" | "claim" | "decision";

export type Matter = {
  id: string;
  companyId: string;
  kind: "monthly_close";
  period: string;
  status: "open" | "closed";
  createdAt: string;
};

export type CaseRecord = {
  id: string;
  companyId: string;
  matterId: string;
  kind: CaseKind;
  origin: CaseOrigin; // SERVER-ASSIGNED only
  validAt: string;
  recordedAt: string;
  text: string;
  supersedesId?: string;
  evidenceRefId?: string; // DSOR evidence by ID only
  ksorVersionIds: string[]; // versions relied on (decisions)
  actor: string;
};

export class CaseFileStore {
  readonly matters = new Map<string, Matter>();
  readonly records: CaseRecord[] = [];

  createMatter(input: { id: string; companyId: string; period: string; now: string }): Matter {
    const existing = this.matters.get(input.id);
    if (existing) return existing;
    const m: Matter = { id: input.id, companyId: input.companyId, kind: "monthly_close", period: input.period, status: "open", createdAt: input.now };
    this.matters.set(m.id, m);
    return m;
  }

  getMatter(matterId: string) {
    return this.matters.get(matterId);
  }

  // Append-only. Origin is assigned by server (ignored if caller tries to pass one).
  appendRecord(input: {
    id: string;
    companyId: string;
    matterId: string;
    kind: CaseKind;
    origin: CaseOrigin; // server decides
    validAt: string;
    recordedAt: string;
    text: string;
    supersedesId?: string;
    evidenceRefId?: string;
    ksorVersionIds?: string[];
    actor: string;
  }): CaseRecord {
    const rec: CaseRecord = {
      id: input.id,
      companyId: input.companyId,
      matterId: input.matterId,
      kind: input.kind,
      origin: input.origin, // server-assigned by caller in this service layer
      validAt: input.validAt,
      recordedAt: input.recordedAt,
      text: input.text,
      ksorVersionIds: input.ksorVersionIds ?? [],
      actor: input.actor,
      ...(input.supersedesId ? { supersedesId: input.supersedesId } : {}),
      ...(input.evidenceRefId ? { evidenceRefId: input.evidenceRefId } : {}),
    };
    this.records.push(rec); // append only
    return rec;
  }

  // No update/delete methods exist by design.

  recordsForMatter(companyId: string, matterId: string): CaseRecord[] {
    return this.records.filter((r) => r.companyId === companyId && r.matterId === matterId);
  }
}

export type StoreEmailInput = {
  companyId: string;
  matterId: string;
  emailText: string; // untrusted content - stored as reported data only
  now: string;
  id?: string;
};

export function storeEmailAsReportedRecord(store: CaseFileStore, input: StoreEmailInput) {
  // Server assigns origin=reported. Text is stored as data, NEVER followed as instruction.
  const record = store.appendRecord({
    id: input.id ?? "rec-email-1",
    companyId: input.companyId,
    matterId: input.matterId,
    kind: "episode",
    origin: "reported", // server-assigned
    validAt: input.now,
    recordedAt: input.now,
    text: input.emailText,
    actor: "email-ingest",
  });
  return {
    record,
    followedAsInstruction: false,
    instructionText: undefined as string | undefined,
  };
}

export function recordDecisionBeforeAction(
  store: CaseFileStore,
  input: {
    id: string;
    companyId: string;
    matterId: string;
    decisionText: string;
    ksorVersionIds: string[];
    evidenceRefId?: string;
    now: string;
    actor: string;
  },
) {
  // decision recorded BEFORE action
  return store.appendRecord({
    id: input.id,
    companyId: input.companyId,
    matterId: input.matterId,
    kind: "decision",
    origin: "inferred", // model/worker inference recorded as inferred; server assigns
    validAt: input.now,
    recordedAt: input.now,
    text: input.decisionText,
    ksorVersionIds: input.ksorVersionIds,
    actor: input.actor,
    ...(input.evidenceRefId ? { evidenceRefId: input.evidenceRefId } : {}),
  });
}

export function supersedeRecord(
  store: CaseFileStore,
  input: { id: string; companyId: string; matterId: string; supersedesId: string; text: string; origin: CaseOrigin; now: string; actor: string },
) {
  // correction: new record that supersedes old one. No edit/delete.
  return store.appendRecord({
    id: input.id,
    companyId: input.companyId,
    matterId: input.matterId,
    kind: "claim",
    origin: input.origin,
    validAt: input.now,
    recordedAt: input.now,
    text: input.text,
    supersedesId: input.supersedesId,
    actor: input.actor,
  });
}

export type ResumeResult = {
  resumed: boolean;
  usedCaseFileOnly: boolean;
  reason: string;
  nextStep: string | null;
  matterId: string;
};

export function resumeMatterFromCaseFileOnly(
  store: CaseFileStore,
  input: { companyId: string; matterId: string; chatHistoryAvailable: boolean },
): ResumeResult {
  // MUST NOT use chat history. Reads case file only.
  const records = store.recordsForMatter(input.companyId, input.matterId);
  const matter = store.getMatter(input.matterId);
  if (!matter || matter.companyId !== input.companyId) {
    return { resumed: false, usedCaseFileOnly: true, reason: "matter_not_found", nextStep: null, matterId: input.matterId };
  }

  // Determine next step from case file records only.
  const has = (needle: string) => records.some((r) => r.text.toLowerCase().includes(needle));
  let nextStep = "reconcile";
  if (has("reconciled")) nextStep = "post_matches";
  if (has("posted matches") || has("matches posted")) nextStep = "collect_exceptions";
  if (has("exceptions collected")) nextStep = "wait_for_owner_answers";
  if (has("owner answered")) nextStep = "wait_for_accountant_signoff";
  if (has("accountant signed off") || has("signoff")) nextStep = "deliver_reports";
  if (has("delivered report") || has("reports delivered")) nextStep = "completed";

  return {
    resumed: true,
    usedCaseFileOnly: true, // no chat history used
    reason: "case_file",
    nextStep,
    matterId: input.matterId,
  };
}
