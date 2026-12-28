const KNOWN_CODES = new Set(["5100", "5200", "5300", "5400", "5500", "5600"]);

// Fallback name -> code mapping. Used only when the answer omits the numeric
// code. Ordered so more specific names match before generic ones.
const NAME_TO_CODE = [
  ["bakery ingredients", "5100"],
  ["shop rent", "5200"],
  ["utilities", "5300"],
  ["packaging", "5400"],
  ["sales - bread and pastries", "5500"],
  ["bread and pastries", "5500"],
  ["bank charges", "5600"],
];

/**
 * Extract the category code from the worker's answer text.
 * Returns the code string (e.g. "5100") or null when no category is found.
 *
 * Primary: an explicit 4-digit chart code (5100-5600) in the answer.
 * Fallback: a known category name mapped to its code (used when the model
 * gives the name but omits the number). This keeps the check deterministic.
 */
export function extractCategoryCode(answer) {
  if (typeof answer !== "string") return null;

  const codeMatches = [...answer.matchAll(/\b(5[1-6]00)\b/g)].map((m) => m[1]);
  if (codeMatches.length > 0) {
    const unique = [...new Set(codeMatches)];
    if (unique.length === 1) return unique[0];
    // Multiple different codes mentioned: prefer the first (the suggestion).
    return codeMatches[0];
  }

  const lower = answer.toLowerCase();
  for (const [name, code] of NAME_TO_CODE) {
    if (lower.includes(name)) return code;
  }

  return null;
}

export default function (output, context) {
  const expectedRaw = context?.vars?.expected_raw;
  const expected =
    expectedRaw === null || expectedRaw === undefined || expectedRaw === "null"
      ? null
      : String(expectedRaw);

  const answer = String(output ?? "");
  const actual = extractCategoryCode(answer);
  const pass = actual === expected;

  return {
    pass,
    score: pass ? 1 : 0,
    reason: pass
      ? `Category code matched expected ${String(expected)}.`
      : `Category code mismatch: expected ${String(expected)}, extracted ${String(actual)} from worker answer.`,
  };
}
