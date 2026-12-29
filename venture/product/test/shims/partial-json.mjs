// CJS-interop shim for workerd bundling. pi-ai imports { parse } from "partial-json".
// Real package is CJS; this ESM shim provides the named export workerd expects.
export function parse(input) {
  const text = String(input ?? "");
  try {
    return JSON.parse(text);
  } catch {
    // Minimal partial-JSON fallback: try trimming trailing incomplete tokens.
    // Good enough for deterministic test stubs (which emit complete JSON).
    let s = text.trimEnd();
    // close open strings/arrays/objects naively
    const stack = [];
    let inStr = false;
    let esc = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === "\\") { esc = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if (ch === '}' || ch === ']') stack.pop();
    }
    if (inStr) s += '"';
    while (stack.length) s += stack.pop();
    return JSON.parse(s);
  }
}

export const parseJSON = parse;
export class MalformedJSON extends Error {}
export class PartialJSON extends Error {}
export const Allow = { ALL: 0 };
export default { parse, parseJSON, MalformedJSON, PartialJSON, Allow };
