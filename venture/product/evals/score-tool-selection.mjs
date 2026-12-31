import fs from 'node:fs';

const cases = fs.readFileSync(new URL('./tool-selection.jsonl', import.meta.url), 'utf8')
  .trim().split(/\r?\n/).filter(Boolean).map(l => JSON.parse(l));

function predict(req) {
  const r = req.toLowerCase();
  // no-tool / out of scope
  if (/(hello|how are you|poem|weather|joke)/.test(r)) return 'none';
  // ambiguous
  if (r === 'can you help with october?' || r === 'fix the books.' || (/help.*october/.test(r) && !/close|question|exception|spend|expense/.test(r)) || (r.includes('fix the books'))) return 'ambiguous';
  // resources
  if (/chart of accounts/.test(r)) return 'resource:chart-of-accounts';
  if (/month report/.test(r)) return 'resource:month-report';
  // tools
  if (/ready to approve|can .* approve|approve\?/.test(r) && /close|month|20\d\d/.test(r)) return 'get_close_status';
  if (/approve/.test(r) && /close/.test(r)) return 'approve_close';
  if (/answer question|answer .*q-/.test(r)) return 'answer_question';
  if (/record .*expense|record an expense|rent expense/.test(r)) return 'record_expense';
  if (/open questions|show me .*questions|questions for/.test(r)) return 'list_open_questions';
  if (/exception/.test(r)) return 'list_exceptions';
  if (/close status|what is left|ready to approve|close ready/.test(r)) return 'get_close_status';
  if (/spend|spent|pay|cash position|profit|compare|how much/.test(r)) return 'ask_books';
  return 'unknown';
}

let pass = 0;
const misses = [];
for (const c of cases) {
  const got = predict(c.request);
  const ok = got === c.expected;
  if (ok) pass++; else misses.push({ id: c.id, request: c.request, expected: c.expected, got });
}
console.log(JSON.stringify({ total: cases.length, pass, fail: cases.length - pass, misses }, null, 2));
process.exit(misses.length ? 1 : 0);
