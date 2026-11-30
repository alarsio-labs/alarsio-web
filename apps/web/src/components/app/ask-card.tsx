"use client";

import { useState } from "react";
import { askQuestion, QUESTION_MAX, STARTERS, type Answer } from "@/lib/ai/ask-client";
import { inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";

// "Ask Alarsio": the owner types a question and reads one answer made from their own data
// (ADR-064). The route checks everything again; this card is only the way in.
export function AskCard({ org }: { org: string }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<Answer | null>(null);
  const [pending, setPending] = useState(false);

  async function ask(text: string) {
    const q = text.trim();
    if (!q || pending) return;
    setPending(true);
    setResult(null);
    setResult(await askQuestion(org, q));
    setPending(false);
  }

  return (
    <Card title="Ask Alarsio" id="ov-ask">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <label className="au-field-row">
          <span className="ax-eyebrow">Your question, in Hindi or English</span>
          <textarea
            className={inputClass}
            rows={2}
            maxLength={QUESTION_MAX}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. aaj kitne log site pe the?"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="ax-btn ax-btn-primary" disabled={pending || !question.trim()} aria-busy={pending || undefined}>
            {pending ? "Thinking…" : "Ask"}
          </button>
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              className="ax-btn ax-btn-secondary"
              disabled={pending}
              onClick={() => {
                setQuestion(s);
                void ask(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </form>
      {result && "error" in result && <Notice kind="error">{result.error}</Notice>}
      {result && "answer" in result && (
        <p className="whitespace-pre-wrap" role="status">
          {result.answer}
        </p>
      )}
    </Card>
  );
}
