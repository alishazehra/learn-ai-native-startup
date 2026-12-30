export type ToolRole = "owner" | "accountant" | "reviewer" | "system";
export type ToolAnnotation = "read_only" | "draft" | "destructive";

export type LedgerToolDef = {
  name: string;
  description: string;
  annotation: ToolAnnotation;
  rolesAllowed: ToolRole[];
  tool: any;
};

export function defineLedgerTool(def: LedgerToolDef): LedgerToolDef {
  return def;
}
