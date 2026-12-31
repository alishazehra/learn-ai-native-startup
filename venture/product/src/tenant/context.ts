import type { Action, AuthSession, MembershipStore, ResolvedTenant, Role } from "./types";

export type ResolveInput = {
  session: AuthSession | null | undefined;
  memberships: MembershipStore;
  // request hints - never trusted for tenant selection
  bodyCompanyId?: string | null;
  headerCompanyId?: string | null;
  pathCompanyId?: string | null;
  // free text / document payloads that may try to smuggle a company
  requestText?: string | null;
};

export type ResolveResult =
  | { ok: true; tenant: ResolvedTenant }
  | { ok: false; status: 401 | 403; reason: string };

const ROLE_TABLE: Record<Role, Record<Action, boolean>> = {
  owner:    { read: true,  record: true,  approve: true,  invite: true,  settings: true,  workflow_start: true,  dsor_command: true },
  reviewer: { read: true,  record: true,  approve: true,  invite: false, settings: false, workflow_start: false, dsor_command: true },
  viewer:   { read: true,  record: false, approve: false, invite: false, settings: false, workflow_start: false, dsor_command: false },
};

export function can(role: Role, action: Action): boolean {
  return ROLE_TABLE[role][action] === true;
}

function explicitCompanyHints(input: ResolveInput): string[] {
  const vals = [input.bodyCompanyId, input.headerCompanyId, input.pathCompanyId]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter((v) => v.length > 0);
  return [...new Set(vals)];
}

function mentionsOtherCompany(requestText: string | null | undefined, sessionCompanyId: string): string | null {
  if (!requestText) return null;
  // Detect explicit company id tokens (e.g. company-b, company-a) that name a different company.
  const matches = requestText.match(/company-[a-z0-9_-]+/gi) || [];
  for (const m of matches) {
    if (m !== sessionCompanyId) return m;
  }
  return null;
}

export async function resolveTenant(input: ResolveInput): Promise<ResolveResult> {
  const session = input.session;
  if (!session?.userId || !session?.activeOrganizationId) {
    return { ok: false, status: 401, reason: "unauthenticated" };
  }

  // Company comes from signed-in session only.
  const companyId = session.activeOrganizationId;

  // If any request hint names another company, refuse. Never switch.
  for (const hint of explicitCompanyHints(input)) {
    if (hint !== companyId) {
      return { ok: false, status: 403, reason: "company_mismatch" };
    }
  }
  const mentioned = mentionsOtherCompany(input.requestText, companyId);
  if (mentioned) {
    return { ok: false, status: 403, reason: "company_mismatch" };
  }

  // Re-check membership in store/DB every request.
  const membership = await input.memberships.getMembership(session.userId, companyId);
  if (!membership || !membership.active || membership.companyId !== companyId) {
    return { ok: false, status: 403, reason: "membership_inactive" };
  }

  return { ok: true, tenant: { userId: session.userId, companyId, role: membership.role } };
}

export function requireAction(tenant: ResolvedTenant, action: Action): ResolveResult | null {
  if (!can(tenant.role, action)) return { ok: false, status: 403, reason: "role_forbidden" };
  return null;
}
