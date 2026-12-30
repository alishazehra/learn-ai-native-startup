import { defineTool } from "@earendil-works/pi-durable";
import { ruleRef } from "../ksor/admitted";
import { defineLedgerTool } from "./types";

type SuggestInput = { entry_text: string; receipt_ref?: string; amount?: number | string; currency?: string };

function normalize(s: string) { return s.toLowerCase(); }

export function suggestCategoryFromRules(input: SuggestInput) {
  const text = normalize(input.entry_text || "");
  // KSoR-admitted rules only. Decision names rule document + version.
  if (/(owner personal|personal coffee|owner cash|drawing)/.test(text)) {
    return { ok: true as const, suggestion: "owner_personal", post_as_business: false, confidence: "rule_match", rule: ruleRef("rules/01-business-expense-vs-owner-personal.md"), note: "Owner personal spending must not be posted as business expense." };
  }
  if (/(rent|shop rent)/.test(text)) {
    return { ok: true as const, suggestion: "rent_5200", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/08-rent.md"), note: "Rent goes to Rent (5200)." };
  }
  if (/(salary|wages|helper salary|staff salary)/.test(text)) {
    return { ok: true as const, suggestion: "salary_wages", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/09-salary.md"), note: "Staff salary/wages expense (not owner drawing)." };
  }
  if (/(electric|utility|electricity)/.test(text)) {
    return { ok: true as const, suggestion: "utilities_5300", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/10-electricity-utility.md"), note: "Utilities go to Utilities (5300)." };
  }
  if (/(delivery|transport|fuel|van)/.test(text)) {
    return { ok: true as const, suggestion: "transport_5400", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/11-transport-delivery.md"), note: "Transport/delivery goes to Transport (5400)." };
  }
  if (/(packaging|bags|boxes)/.test(text)) {
    return { ok: true as const, suggestion: "packaging_5600", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/12-packaging.md"), note: "Packaging goes to Packaging (5600)." };
  }
  if (/(bank fee|sms fee|bank charge)/.test(text)) {
    return { ok: true as const, suggestion: "bank_charges", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/13-bank-charges.md"), note: "Bank fee is bank charge, not sale/purchase." };
  }
  if (/(refund|return)/.test(text)) {
    return { ok: true as const, suggestion: "refund_adjustment", post_as_business: false, confidence: "rule_match", rule: ruleRef("rules/16-refund-return.md"), note: "Refund/return is adjustment; original stays traceable." };
  }
  if (/(loan installment|loan instalment)/.test(text)) {
    return { ok: true as const, suggestion: "unclear_loan_split", post_as_business: false, confidence: "rule_match", rule: ruleRef("rules/14-loan-installment-split.md"), note: "Do not post full loan installment without principal/interest split evidence; mark unclear." };
  }
  if (/(flour|supplies|ingredient|stock)/.test(text)) {
    return { ok: true as const, suggestion: "ingredients_5100", post_as_business: true, confidence: "rule_match", rule: ruleRef("rules/01-business-expense-vs-owner-personal.md"), note: "Business cost for shop stock is business expense (example: Ingredients 5100)." };
  }
  return { ok: true as const, suggestion: "unclear", post_as_business: false, confidence: "no_rule_match", rule: ruleRef("rules/20-never-post-unclear-item.md"), note: "No admitted rule matched confidently; mark unclear and ask owner. Never post unclear item." };
}

export function makeSuggestCategoryTool() {
  return defineLedgerTool({
    name: "suggest_category",
    description: "Read-only category suggestion from admitted KSoR rules. No posting. Names rule document+version.",
    annotation: "read_only",
    rolesAllowed: ["owner", "accountant", "reviewer", "system"],
    tool: defineTool({
      name: "suggest_category",
      description: "Suggest category from admitted KSoR rules/evidence. No posting. Returns rule document + version.",
      parameters: {
        type: "object",
        properties: {
          entry_text: { type: "string" },
          receipt_ref: { type: "string" },
          amount: { anyOf: [{ type: "number" }, { type: "string" }] },
          currency: { type: "string" },
        },
        required: ["entry_text"],
        additionalProperties: false,
      } as const,
      replay: "safe",
      execute: async (args: any) => {
        const result = suggestCategoryFromRules(args as SuggestInput);
        return {
          output: [{ type: "text" as const, text: JSON.stringify(result) }],
          structuredOutput: result,
          details: result,
        };
      },
    }),
  });
}

