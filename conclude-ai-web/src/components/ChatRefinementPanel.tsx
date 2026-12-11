"use client";

import { useState, type FormEvent } from "react";
import { fetchWithSupabaseSession } from "@/lib/supabase/browser";
import type { AnalysisDraft, AskResponse, ChatMessage } from "@/types/conclude";
import { isAnalysisDraft, isRecord } from "@/types/conclude";

interface ChatRefinementPanelProps {
  documentText: string;
  documentId: string | null;
  draft: AnalysisDraft | null;
  onDraftChange: (draft: AnalysisDraft) => void;
}

function isAskResponse(value: unknown): value is AskResponse {
  return (
    isRecord(value) &&
    typeof value.reply === "string" &&
    isAnalysisDraft(value.draft) &&
    (value.chatSessionId === undefined || typeof value.chatSessionId === "string")
  );
}

export default function ChatRefinementPanel({
  documentText,
  documentId,
  draft,
  onDraftChange,
}: ChatRefinementPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string>();
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = message.trim();
    if (!text || !draft || !documentId || pending) return;

    const userMessage: ChatMessage = { role: "user", content: text };
    const history = [...messages, userMessage];
    setMessages(history);
    setMessage("");
    setError("");
    setPending(true);

    try {
      const response = await fetchWithSupabaseSession("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentText,
          currentDraft: draft,
          chatHistory: history.slice(-40),
          message: text,
          documentId,
          ...(sessionId ? { chatSessionId: sessionId } : {}),
        }),
      });
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The assistant returned an invalid response.");
      }
      if (!response.ok || !isAskResponse(payload)) {
        const messageText =
          isRecord(payload) &&
          isRecord(payload.error) &&
          typeof payload.error.message === "string"
            ? payload.error.message
            : "The assistant returned an invalid response.";
        throw new Error(messageText);
      }

      setMessages((current) => [
        ...current,
        { role: "assistant", content: payload.reply },
      ]);
      if (payload.chatSessionId) setSessionId(payload.chatSessionId);
      onDraftChange(payload.draft);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "The assistant could not complete this request.",
      );
    } finally {
      setPending(false);
    }
  }

  const enabled = Boolean(documentText && draft && documentId);

  return (
    <section className="panel chat-panel" aria-labelledby="chat-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow mono">03 / REVIEW & REFINE</p>
          <h2 id="chat-title">Ask the document</h2>
        </div>
        <span className="tag mono">Q&amp;A / EDIT</span>
      </div>

      <div className="chat-log" aria-live="polite">
        {!enabled && (
          <div className="chat-placeholder">
            <span className="mono">READY WHEN YOU ARE</span>
            <p>Upload or select a saved document to ask questions and refine its draft.</p>
          </div>
        )}
        {messages.map((entry, index) => (
          <article className={`chat-message ${entry.role}`} key={`${index}-${entry.role}`}>
            <span className="mono message-role">{entry.role === "user" ? "YOU" : "CONCLUDE AI"}</span>
            <p>{entry.content}</p>
          </article>
        ))}
        {pending && (
          <div className="chat-message assistant" role="status">
            <span className="mono message-role">CONCLUDE AI</span>
            <p className="muted">Reading the document…</p>
          </div>
        )}
      </div>

      {error && <p className="form-message chat-error" role="alert">{error}</p>}
      <form className="chat-form" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="chat-message">Ask a question or request a draft edit</label>
        <textarea
          id="chat-message"
          rows={2}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={enabled ? "Ask a question or request a change…" : "Select a document to begin"}
          disabled={!enabled || pending}
          maxLength={4_000}
        />
        <button
          className="button button-primary chat-send"
          type="submit"
          disabled={!enabled || pending || !message.trim()}
          aria-label="Send message"
        >
          {pending ? "…" : "SEND ↗"}
        </button>
      </form>
      <p className="chat-footnote mono">ANSWERS GROUNDED IN THE SOURCE DOCUMENT</p>
    </section>
  );
}