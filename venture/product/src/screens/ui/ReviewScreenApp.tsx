import React, { useMemo, useState } from "react";

export type ReviewQuestion = {
  question_id: string;
  prompt: string;
  status: string;
  worker_suggestion?: string;
  reason?: string;
  amount_pkr?: string;
  source?: string;
};

export type ReviewScreenData = {
  month: string;
  status?: { status: string; open_questions_count: number; exceptions_count: number; as_of: string } | null;
  questions: ReviewQuestion[];
  role?: "owner" | "reviewer" | "viewer";
  mode?: "mcp-app" | "approval-link";
  drafts?: Record<string, string>; // per question_id, exact text
};

type Props = {
  data: ReviewScreenData;
  onAnswer?: (q: ReviewQuestion, answer: string) => Promise<void> | void;
  onApprove?: () => Promise<void> | void;
  onDraftChange?: (questionId: string, value: string, allDrafts: Record<string, string>) => void;
};

export function ReviewScreenApp({ data, onAnswer, onApprove, onDraftChange }: Props) {
  const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...(data.drafts || {}) }));
  const [message, setMessage] = useState<string>("");

  // Restore drafts when data.drafts arrives/changes (e.g. loaded from viewState/server), per question id only.
  React.useEffect(() => {
    if (data.drafts && Object.keys(data.drafts).length > 0) {
      setDrafts((prev) => ({ ...data.drafts, ...prev }));
    }
  }, [data.drafts]);
  const knownRole = data.role;
  const canApprove = knownRole === "reviewer"; // visible only to accountant/reviewer; server still enforces
  const questions = data.questions || [];

  const statusLine = useMemo(() => {
    const s = data.status;
    if (!s) return `Month ${data.month}`;
    return `${data.month} · ${s.status} · ${s.open_questions_count} open question(s) · ${s.exceptions_count} exception(s) · as of ${String(s.as_of).slice(0, 10)}`;
  }, [data]);

  async function accept(q: ReviewQuestion) {
    const answer = q.worker_suggestion || "Accepted";
    setDrafts((d) => ({ ...d, [q.question_id]: answer }));
    await onAnswer?.(q, answer);
    setMessage(`Accepted ${q.question_id}.`);
  }
  async function correct(q: ReviewQuestion) {
    const answer = drafts[q.question_id] || q.worker_suggestion || "";
    await onAnswer?.(q, answer);
    setMessage(`Saved correction for ${q.question_id}.`);
  }

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: 16, fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ marginBottom: 4 }}>October close review</h1>
      <p style={{ color: "GrayText", marginTop: 0 }}>{statusLine}</p>

      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {questions.map((q) => (
          <li key={q.question_id} style={{ border: "1px solid color-mix(in srgb, CanvasText 20%, Canvas)", borderRadius: 10, padding: 12, margin: "12px 0" }}>
            <div style={{ fontSize: 12, color: "GrayText" }}>{q.question_id}</div>
            <p><strong>Question:</strong> {q.prompt}</p>
            <p><strong>Worker suggestion:</strong> {q.worker_suggestion || ""}</p>
            <p><strong>Reason:</strong> {q.reason || ""}</p>
            {(q.amount_pkr || q.source) ? <p><strong>Amount/source:</strong> {[q.amount_pkr ? `${q.amount_pkr} PKR` : null, q.source].filter(Boolean).join(" | ")}</p> : null}
            <label htmlFor={`ans-${q.question_id}`} style={{ display: "block", fontWeight: 600 }}>Answer / correction</label>
            <textarea
              id={`ans-${q.question_id}`}
              aria-label={`Answer for ${q.question_id}`}
              value={drafts[q.question_id] ?? q.worker_suggestion ?? ""}
              onChange={(e) => {
                const value = e.target.value;
                setDrafts((d) => {
                  const next = { ...d, [q.question_id]: value }; // keyed by question id, exact text
                  onDraftChange?.(q.question_id, value, next);
                  return next;
                });
                setMessage("Draft saved.");
              }}
              style={{ width: "100%", minHeight: 72, marginTop: 6, font: "inherit" }}
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <button type="button" aria-label={`Accept suggestion for ${q.question_id}`} onClick={(e) => { if (!e.isTrusted) return; void accept(q); }} style={{ minHeight: 44, padding: "8px 14px" }}>Accept</button>
              <button type="button" aria-label={`Correct suggestion for ${q.question_id}`} onClick={(e) => { if (!e.isTrusted) return; void correct(q); }} style={{ minHeight: 44, padding: "8px 14px" }}>Correct</button>
            </div>
          </li>
        ))}
      </ul>

      <section aria-label="Approval" style={{ borderTop: "1px solid color-mix(in srgb, CanvasText 20%, Canvas)", marginTop: 16, paddingTop: 12 }}>
        <h2>Approve close</h2>
        <p style={{ color: "GrayText" }}>Visible to accountant/reviewer only. Server enforces role, maker-checker, and blocked-close checks.</p>
        {canApprove ? (
          <button type="button" aria-label="Approve close" onClick={(e) => { if (!e.isTrusted) return; void onApprove?.(); }} style={{ minHeight: 44, padding: "8px 14px" }}>Approve close</button>
        ) : knownRole ? (
          <p style={{ color: "GrayText" }} aria-label="Approval restricted">Approval available to reviewer/accountant only.</p>
        ) : (
          <p style={{ color: "GrayText" }} aria-label="Approval loading">Loading your role…</p>
        )}
      </section>

      <p role="status" aria-live="polite" style={{ marginTop: 12, color: "GrayText" }}>{message}</p>
      <p style={{ color: "GrayText" }}>Text fallback: the same review and actions are available by text when no screen is shown.</p>
    </main>
  );
}
