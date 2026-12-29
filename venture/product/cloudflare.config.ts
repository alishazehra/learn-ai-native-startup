import { defineConfig, exports } from "cf/config";

/**
 * Step 16 setup only (no worker code yet).
 *
 * Cloudflare CLI (cf 1.x) typed config API, per Cloudflare docs:
 * - https://developers.cloudflare.com/containers/configuration/wrangler/#minimal-configuration
 *   (Cloudflare CLI tab: defineConfig/exports from "cf/config"; worker.exports with
 *    exports.durableObject({ storage: "sqlite" }))
 * - https://developers.cloudflare.com/cf/wrangler/migrate/
 *   (shows defineConfig from "cf/config" and Durable Object lifecycle via
 *    exports.durableObject({ storage: "sqlite" }) instead of wrangler migrations)
 *
 * Durable Objects are declared with exports.durableObject (required by Step 16).
 * No containers, no bindings guessed beyond what docs show. Worker code is added later.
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
    },
  },
});
