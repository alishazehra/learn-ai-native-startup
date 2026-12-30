import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/contract/dsor-contract.native.test.ts"],
    pool: "forks",
  },
});
