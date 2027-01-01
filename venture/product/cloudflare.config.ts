import { bindings, defineConfig, exports } from "cf/config";

/**
 * Step 16 foundation comparison.
 *
 * Cloudflare CLI (cf 1.x) typed config API, per Cloudflare docs:
 * - https://developers.cloudflare.com/containers/configuration/wrangler/#minimal-configuration
 *   (Cloudflare CLI tab: defineConfig/exports from "cf/config"; worker.exports with
 *    exports.durableObject({ storage: "sqlite" }))
 * - https://developers.cloudflare.com/cf/wrangler/migrate/
 *   (shows defineConfig from "cf/config" and Durable Object lifecycle via
 *    exports.durableObject({ storage: "sqlite" }) instead of wrangler migrations)
 *   (shows bindings.durableObject in worker.env example)
 *
 * Durable Objects are declared with exports.durableObject (required by Step 16).
 */
export default defineConfig({
  worker: {
    name: "ledger-desk-product",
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
        worker: "ledger-desk-product",
        exportName: "PiDurableWorker",
      }),
      SDK_WORKER: bindings.durableObject({
        worker: "ledger-desk-product",
        exportName: "SdkWorker",
      }),
      REVIEW_DRAFT_DO: bindings.durableObject({
        worker: "ledger-desk-product",
        exportName: "ReviewDraftDO",
      }),
    },
  },
});




