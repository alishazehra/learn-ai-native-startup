export type Role = "owner" | "reviewer" | "viewer";

export type Action = "read" | "record" | "approve" | "invite" | "settings" | "workflow_start" | "dsor_command";

// Better Auth-shaped session source (part2 will replace stub source only, not guard logic).
export type AuthSession = {
  userId: string;
  activeOrganizationId: string;
};

export type ResolvedTenant = {
  userId: string;
  companyId: string;
  role: Role;
};

export type TenantRecord = { id: string; name: string };
export type Membership = { userId: string; companyId: string; role: Role; active: boolean };

export type Expense = { id: string; companyId: string; amountPkr: string; note: string; createdBy: string };
export type PendingAction = { id: string; companyId: string; kind: "approval"; status: "pending" | "approved"; requestedBy: string };

export type ApprovalLink = { id: string; companyId: string; actionId: string; reviewerUserId: string; used: boolean };

export type PhoneLink = { phone: string; userId: string; companyId: string; role: Role; active: boolean };
export type OneTimeCode = { phone: string; code: string; userId: string; companyId: string; used: boolean };

export interface MembershipStore {
  getMembership(userId: string, companyId: string): Promise<Membership | null> | Membership | null;
}
