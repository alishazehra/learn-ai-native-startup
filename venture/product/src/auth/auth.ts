import { betterAuth } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import { mcp } from "@better-auth/mcp";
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

export function createAuth(databaseUrl: string, opts?: { baseURL?: string; secret?: string; trustedOrigins?: string[]; mcpResource?: string }) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const resource = opts?.mcpResource || (opts?.baseURL ? `${opts.baseURL.replace(/\/$/, "")}/mcp` : "http://127.0.0.1:8787/mcp");
  return betterAuth({
    database: pool,
    baseURL: opts?.baseURL,
    secret: opts?.secret,
    trustedOrigins: opts?.trustedOrigins,
    emailAndPassword: { enabled: true },
    // MCP plugin docs require JWT plugin; disable JWT's /token route per docs.
    disabledPaths: ["/token"],
    // Secrets/URLs come from env in real wiring; local scripts pass env-provided values.
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      organization({
        ac,
        roles: { owner, reviewer, viewer },
        creatorRole: "owner",
        // App code enforces the role table; DB membership is source of role.
      }),
      // Step 21: MCP OAuth plugin (Better Auth) - exposes OAuth protected-resource/discovery metadata for MCP.
      // Keep emailAndPassword + organization intact for Step 20 flows.
      // DCR enabled for local proof/Inspector (CIMD transport on Workers needs injected safe transport; deferred, see NOTES).
      mcp({
        resource,
        loginPage: "/sign-in",
        consentPage: "/consent",
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
