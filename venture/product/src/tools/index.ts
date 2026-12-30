import { createRegistry, defineExtension } from "@earendil-works/pi-durable";
import { makeGetSuppliesSpendTool } from "./get_supplies_spend";
import { makeListTransactionsTool } from "./list_transactions";
import { makeSuggestCategoryTool } from "./suggest_category";
import type { LedgerToolDef } from "./types";

export type ToolRegistryContext = {
  companyId: string; // from caller/session, never tool input
};

export function buildLedgerToolDefs(ctx: ToolRegistryContext): LedgerToolDef[] {
  // Read-only tools first (part 1). Defined once.
  return [
    makeListTransactionsTool(ctx.companyId),
    makeSuggestCategoryTool(),
    makeGetSuppliesSpendTool(),
  ];
}

export function buildLedgerRegistry(ctx: ToolRegistryContext) {
  const defs = buildLedgerToolDefs(ctx);
  const registry = createRegistry();
  registry.install(defineExtension({ name: "ledger-desk-tools-v1", tools: defs.map((d) => d.tool) }));
  return { registry, defs };
}

export function toolManifest(defs: LedgerToolDef[]) {
  return defs.map((d) => ({
    name: d.name,
    description: d.description,
    annotation: d.annotation,
    rolesAllowed: d.rolesAllowed,
  }));
}
