import type { AuthSession } from "./types";

// Maps a Better Auth session (from auth.api.getSession) to our tenant session source.
// Part2 wiring: replace stub session source only, not guard logic.
export function authSessionFromBetterAuth(session: any): AuthSession | null {
  const userId = session?.user?.id ?? session?.session?.userId;
  const activeOrganizationId = session?.session?.activeOrganizationId;
  if (!userId || !activeOrganizationId) return null;
  return { userId: String(userId), activeOrganizationId: String(activeOrganizationId) };
}
