import { bindings, defineConfig, exports } from "cf/config";

/**
 * Step 21 staging deploy config (separate worker). 
 * Set BETTER_AUTH_URL and MCP_RESOURCE to the actual deployed workers.dev URL after first deploy.
 * Do NOT set MCP_LOCAL_DEV_PROOF.
 * Secrets (set via `cf workers secrets update ...`, never in config): DATABASE_URL, BETTER_AUTH_SECRET.
 */
export default defineConfig({
  worker: {
    name: "ledger-desk-staging",
    entrypoint: "src/index.ts",
    compatibilityDate: "2026-12-29",
    compatibilityFlags: ["nodejs_compat"],
    exports: {
      PiDurableWorker: exports.durableObject({ storage: "sqlite" }),
      SdkWorker: exports.durableObject({ storage: "sqlite" }),
      ReviewDraftDO: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      PI_WORKER: bindings.durableObject({
        worker: "ledger-desk-staging",
        exportName: "PiDurableWorker",
      }),
      SDK_WORKER: bindings.durableObject({
        worker: "ledger-desk-staging",
        exportName: "SdkWorker",
      }),
      REVIEW_DRAFT_DO: bindings.durableObject({
        worker: "ledger-desk-staging",
        exportName: "ReviewDraftDO",
      }),
      // Replace with actual staging workers.dev URL after deploy.
      BETTER_AUTH_URL: bindings.text("https://ledger-desk-staging.workers.dev"),
      MCP_RESOURCE: bindings.text("https://ledger-desk-staging.workers.dev/mcp"),
      // MCP_LOCAL_DEV_PROOF intentionally unset.
    },
  },
});
