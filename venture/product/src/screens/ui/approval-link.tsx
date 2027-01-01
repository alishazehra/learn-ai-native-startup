import React from "react";
import { createRoot } from "react-dom/client";
import { ReviewScreenApp, type ReviewScreenData } from "./ReviewScreenApp";

function getInitialData(): ReviewScreenData {
  const el = document.getElementById("review-data");
  if (el?.textContent) {
    try { return JSON.parse(el.textContent); } catch {}
  }
  return { month: "2026-10", questions: [] };
}

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "include" });
  return res.json().catch(() => ({}));
}

function mount() {
  const rootEl = document.getElementById("root");
  if (!rootEl) return;
  const data = getInitialData();
  const root = createRoot(rootEl);
  root.render(
    <ReviewScreenApp
      data={{ ...data, mode: "approval-link" }}
      onAnswer={async (q, answer) => {
        await postJson("/api/review/answer", { month: data.month, question_id: q.question_id, answer_text: answer, idempotency_key: `link-${q.question_id}-${Date.now()}` });
      }}
      onApprove={async () => {
        await postJson("/api/review/approve", { month: data.month, idempotency_key: `link-approve-${data.month}-${Date.now()}` });
      }}
    />
  );
}

mount();
