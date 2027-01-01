import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@modelcontextprotocol/ext-apps";
import { ReviewScreenApp, type ReviewScreenData } from "./ReviewScreenApp";

function getInitialData(): ReviewScreenData {
  const el = document.getElementById("review-data");
  if (el?.textContent) {
    try { return JSON.parse(el.textContent); } catch {}
  }
  return { month: "2026-10", questions: [] };
}

function toData(params: any): ReviewScreenData | null {
  const candidates = [params?.structuredContent, params?.params?.structuredContent, params?.result?.structuredContent, params];
  for (const sc of candidates) {
    if (!sc || typeof sc !== "object") continue;
    if (Array.isArray((sc as any).questions)) return sc as ReviewScreenData;
    if ((sc as any).result && Array.isArray((sc as any).result.questions)) return (sc as any).result as ReviewScreenData;
  }
  return null;
}

function sanitizeDrafts(d: any): Record<string, string> {
  if (!d || typeof d !== "object" || Array.isArray(d)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) {
    if (typeof k === "string" && typeof v === "string") out[k] = v; // exact string, per question id
  }
  return out;
}

function Root() {
  const [data, setData] = useState<ReviewScreenData>(getInitialData());
  const [app] = useState(() => new App({ name: "ledger-desk-review", version: "0.1.0" }));
  const dataRef = useRef(data);
  dataRef.current = data;

  async function callTool(name: string, args: Record<string, unknown>) {
    try {
      const r = await (app as any).callServerTool({ name, arguments: args });
      const next = toData(r);
      if (next) setData((prev) => ({ ...prev, ...next, questions: next.questions ?? prev.questions, drafts: prev.drafts }));
      return r;
    } catch {
      return null;
    }
  }

  async function loadDraft(month: string) {
    try {
      const r = await (app as any).callServerTool({ name: "load_review_draft", arguments: { month } });
      const sc = (r as any)?.structuredContent ?? (r as any)?.result?.structuredContent ?? r;
      const drafts = sanitizeDrafts(sc?.drafts);
      if (Object.keys(drafts).length) setData((prev) => ({ ...prev, drafts: { ...drafts, ...(prev.drafts || {}) } }));
    } catch {}
  }

  useEffect(() => {
    (app as any).ontoolresult = (params: any) => {
      const next = toData(params);
      if (next) setData((prev) => ({ ...prev, ...next, questions: next.questions ?? prev.questions, drafts: prev.drafts }));
    };
    (app as any).ontoolinput = (params: any) => {
      const next = toData(params);
      if (next) setData((prev) => ({ ...prev, ...next, questions: next.questions ?? prev.questions, drafts: prev.drafts }));
    };
    (app as any).onhostcontextchanged = () => {};
    app.connect().then(() => { void loadDraft(getInitialData().month || "2026-10"); }).catch(() => {});
  }, [app]); // eslint-disable-line

  async function persistDrafts(allDrafts: Record<string, string>) {
    // Do NOT update parent data.drafts here; that would re-render and can steal focus/remount.
    try {
      await (app as any).callServerTool({ name: "save_review_draft", arguments: { month: dataRef.current.month || "2026-10", drafts: sanitizeDrafts(allDrafts) } });
    } catch {}
  }

  return (
    <ReviewScreenApp
      data={data}
      onDraftChange={(_qid, _value, allDrafts) => { void persistDrafts(allDrafts); }}
      onAnswer={async (q, answer) => {
        await callTool("answer_question", { question_id: q.question_id, answer_text: answer, idempotency_key: `ui-${q.question_id}-${Date.now()}` });
      }}
      onApprove={async () => {
        await callTool("approve_close", { month: dataRef.current.month, idempotency_key: `ui-approve-${dataRef.current.month}-${Date.now()}` });
      }}
    />
  );
}

const rootEl = document.getElementById("root");
if (rootEl) createRoot(rootEl).render(<Root />);