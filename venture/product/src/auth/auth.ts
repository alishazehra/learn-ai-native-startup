import { betterAuth } from "better-auth";
import { organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import pg from "pg";

// Better Auth + organization plugin (Step 20).
// Roles: owner / reviewer / viewer (founder decision). Role enforcement is in app code;
// membership is re-checked in DB every request (never trust session claim alone).
const ac = createAccessControl(defaultStatements);

const owner = ac.newRole({
  organization: ["update", "delete"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
  team: ["create", "update", "delete"],
  ac: ["create", "read", "update", "delete"],
});
const reviewer = ac.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: [],
});
const viewer = ac.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: [],
});

export function createAuth(databaseUrl: string, opts?: { baseURL?: string; secret?: string; trustedOrigins?: string[] }) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  return betterAuth({
    database: pool,
    baseURL: opts?.baseURL,
    secret: opts?.secret,
    trustedOrigins: opts?.trustedOrigins,
    emailAndPassword: { enabled: true },
    // Secrets/URLs come from env in real wiring; local scripts pass env-provided values.
    plugins: [
      organization({
        ac,
        roles: { owner, reviewer, viewer },
        creatorRole: "owner",
        // App code enforces the role table; DB membership is source of role.
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
