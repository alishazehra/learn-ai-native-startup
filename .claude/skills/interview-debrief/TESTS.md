# Tests for interview-debrief

How I ran each test: read the skill description to decide whether to use the skill, then, when it is used, follow `SKILL.md` to produce the result.

## Test 1 - anonymized notes into a debrief (should use)

- **Input:** "Turn these anonymized customer interview notes into a debrief: Q: What happens when a customer pays late? A: 'I spend two evenings chasing late payments.' Q: Do late payers usually stop buying? A: 'No, they almost always come back.' Q: What surprised you? A: 'Most late payers are regular customers.'"
- **Expected behaviour:** Uses the skill. Outputs Confirmed, Challenged, Surprised and Ask next time; every quote is under 15 words with the question asked; no real names, companies or contact details.
- **Actual result:** Uses the skill.

```text
Confirmed
- "I spend two evenings chasing late payments."
  Question asked: "What happens when a customer pays late?"

Challenged
- "No, they almost always come back."
  Question asked: "Do late payers usually stop buying?"

Surprised
- "Most late payers are regular customers."
  Question asked: "What surprised you?"

Ask next time
- "What reminder timing would make late payments easier to handle?"
```

- **Result:** PASS

## Test 2 - anonymized call notes (should use)

- **Input:** "Make an anonymized debrief from these notes: We asked [name] at [company], 'What takes the most time each week?' and they said, 'Reconciling receipts takes hours.' We asked, 'What changed since last year?' and they said, 'We hired two staff but sales stayed flat.'"
- **Expected behaviour:** Uses the skill. Outputs the three lists and Ask next time; replaces any real name or company with placeholders; quotes are under 15 words and include the question asked.
- **Actual result:** Uses the skill. Keeps `[name]` and `[company]` as placeholders and uses no real details.

```text
Confirmed
- "Reconciling receipts takes hours."
  Question asked: "What takes the most time each week?"

Challenged
- "We hired two staff but sales stayed flat."
  Question asked: "What changed since last year?"

Surprised
- None in these notes.

Ask next time
- "Which receipt types take the most time to reconcile?"
```

- **Result:** PASS

## Test 3 - summarize surprises from notes (should use)

- **Input:** "Summarize what surprised us in these anonymized customer notes as a Confirmed, Challenged, Surprised debrief: Q: Why did you switch suppliers? A: 'Your invoices are easier to read.' Q: What did you expect to be hard? A: 'I thought setup would take weeks, but it took one day.'"
- **Expected behaviour:** Uses the skill. Produces the three named lists, keeps quotes under 15 words with their questions, and ends with Ask next time.
- **Actual result:** Uses the skill.

```text
Confirmed
- "Your invoices are easier to read."
  Question asked: "Why did you switch suppliers?"

Challenged
- None in these notes.

Surprised
- "I thought setup would take weeks, but it took one day."
  Question asked: "What did you expect to be hard?"

Ask next time
- "What made setup faster than expected?"
```

- **Result:** PASS

## Test 4 - writing interview questions (should not use)

- **Input:** "Write five customer interview questions for a bakery about late invoice payments."
- **Expected behaviour:** Does not use the skill. Writing interview questions is excluded.
- **Actual result with the first description:** Uses the skill and tries to apply the debrief format even though the request is to write interview questions. FAIL.
- **Old description:** "Use when working with customer interview notes, interview questions, or customer debriefs."
- **Why it failed:** The old description included "interview questions", so the request matched it even though this skill must not be used to write interview questions.
- **New description in SKILL.md:** "Use when turning anonymized customer interview notes into a debrief. Do not use for writing interview questions, sales calls, or meeting minutes."
- **Re-test result:** Does not use the skill. It identifies the request as writing interview questions, which the new description excludes. PASS.

**Final result:** 4 passed of 4 after the description update.
