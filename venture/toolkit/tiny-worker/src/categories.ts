// The one tool for this tiny worker. Everything here is made up:
// a made-up chart of accounts for a made-up bakery, with no real customer data.
import { z } from "zod";

// The typed input schema. Zod gives us both the TypeScript type and the JSON Schema
// the model reads, so invalid tool input is caught in code before the lookup runs.
export const lookupCategoriesInputSchema = z.object({
  bankLine: z
    .string()
    .trim()
    .min(1)
    .describe(
      "The full bank statement line to categorize, for example 'METRO FLOUR SUPPLY 4,250.00 DR'.",
    ),
});

export type LookupCategoriesInput = z.infer<typeof lookupCategoriesInputSchema>;

// The tool's name and description tell the model WHAT it does and WHEN to use it.
// A vague description is why models skip tools and guess instead.
export const lookupCategoriesTool = {
  name: "lookupCategories",
  description:
    "Look up the made-up bakery's chart of accounts and suggest one category for a bank statement line. Use this whenever the task asks for a category for a bank line, before answering; do not guess a category. Pass the full bank statement line as bankLine.",
  input_schema: (() => {
    const schema = z.toJSONSchema(lookupCategoriesInputSchema) as Record<string, unknown>;
    delete schema.$schema;
    return schema;
  })(),
};

// A small made-up chart of accounts. Keywords are how the made-up lookup matches a line.
const CHART_OF_ACCOUNTS = [
  {
    code: "5100",
    name: "Bakery Ingredients",
    keywords: ["FLOUR", "SUGAR", "YEAST", "BUTTER", "EGG", "MILK"],
  },
  {
    code: "5200",
    name: "Shop Rent",
    keywords: ["RENT", "LANDLORD"],
  },
  {
    code: "5300",
    name: "Utilities",
    keywords: ["ELECTRIC", "K-ELECTRIC", "WATER", "GAS", "SSGC"],
  },
  {
    code: "5400",
    name: "Packaging",
    keywords: ["PACKAGING", "BOX", "BAG"],
  },
  {
    code: "5500",
    name: "Sales - Bread and Pastries",
    keywords: ["CUSTOMER", "SALE", "DEPOSIT", "POS"],
  },
  {
    code: "5600",
    name: "Bank Charges",
    keywords: ["BANK CHARGE", "FEE"],
  },
] as const;

// The actual function the agent loop runs when the model asks for lookupCategories.
export function lookupCategories(input: LookupCategoriesInput) {
  const parsed = lookupCategoriesInputSchema.parse(input);
  const line = parsed.bankLine.toUpperCase();
  const account = CHART_OF_ACCOUNTS.find((item) =>
    item.keywords.some((keyword) => line.includes(keyword)),
  );

  return {
    note: "Made-up chart of accounts for a made-up bakery. Not real accounting advice.",
    bankLine: parsed.bankLine,
    suggestedCategory: account ? { code: account.code, name: account.name } : null,
    matchedKeyword: account
      ? (account.keywords.find((keyword) => line.includes(keyword)) ?? null)
      : null,
    chartOfAccounts: CHART_OF_ACCOUNTS.map(({ code, name }) => ({ code, name })),
  };
}
