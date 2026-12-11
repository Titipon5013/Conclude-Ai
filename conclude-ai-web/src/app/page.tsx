"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ChatRefinementPanel from "@/components/ChatRefinementPanel";
import DraftViewer from "@/components/DraftViewer";
import FileUploadZone from "@/components/FileUploadZone";
import StatusBadge from "@/components/StatusBadge";
import { fetchWithSupabaseSession } from "@/lib/supabase/browser";
import type {
  AnalysisDraft,
  ApiError,
  Category,
  ProcessingState,
  SavedDocument,
  UploadResponse,
} from "@/types/conclude";
import {
  isAnalysisDraft,
  isApiErrorCode,
  isCategory,
  isRecord,
  isSavedDocument,
} from "@/types/conclude";

interface HistoryPayload {
  categories: Category[];
  documents: SavedDocument[];
}

function isHistoryPayload(value: unknown): value is HistoryPayload {
  return (
    isRecord(value) &&
    Array.isArray(value.categories) &&
    value.categories.every(isCategory) &&
    Array.isArray(value.documents) &&
    value.documents.every(isSavedDocument)
  );
}

function isUploadResponse(value: unknown): value is UploadResponse {
  return (
    isRecord(value) &&
    isRecord(value.document) &&
    isSavedDocument(value.document) &&
    isAnalysisDraft(value.analysis) &&
    typeof value.extractedText === "string"
  );
}

function getError(value: unknown, fallback: string): ApiError {
  if (
    isRecord(value) &&
    isRecord(value.error) &&
    isApiErrorCode(value.error.code) &&
    typeof value.error.message === "string"
  ) {
    return {
      code: value.error.code,
      message: value.error.message,
    };
  }
  return { code: "INTERNAL_ERROR", message: fallback };
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "DATE UNAVAILABLE"
    : new Intl.DateTimeFormat("en", {
        year: "numeric",
        month: "short",
        day: "2-digit",
      })
        .format(date)
        .toUpperCase();
}

export default function Home() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [documents, setDocuments] = useState<SavedDocument[]>([]);
  const [historyMessage, setHistoryMessage] = useState("");
  const [currentDocument, setCurrentDocument] = useState<SavedDocument | null>(null);
  const [documentText, setDocumentText] = useState("");
  const [draft, setDraft] = useState<AnalysisDraft | null>(null);
  const [processing, setProcessing] = useState<ProcessingState>({ status: "idle" });

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetchWithSupabaseSession("/api/history", {
        cache: "no-store",
      });
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("Saved history returned an invalid response.");
      }
      if (!response.ok || !isHistoryPayload(payload)) {
        throw new Error(getError(payload, "Saved history could not be loaded.").message);
      }
      setCategories(payload.categories);
      setDocuments(payload.documents);
      setHistoryMessage("");
    } catch (error) {
      setHistoryMessage(
        error instanceof Error ? error.message : "Saved history could not be loaded.",
      );
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  async function uploadDocument(file: File, categoryId: string) {
    setProcessing({ status: "validating", fileName: file.name });
    const formData = new FormData();
    formData.append("file", file);
    formData.append("categoryId", categoryId);
    setProcessing({ status: "extracting", fileName: file.name });

    try {
      const response = await fetchWithSupabaseSession("/api/conclude/file", {
        method: "POST",
        body: formData,
      });
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("The document service returned an invalid response.");
      }
      if (!response.ok || !isUploadResponse(payload)) {
        throw getError(payload, "The document could not be processed.");
      }
      setCurrentDocument({
        ...payload.document,
        document_text: payload.extractedText,
        analysis: payload.analysis,
      });
      setDocumentText(payload.extractedText);
      setDraft(payload.analysis);
      setProcessing({ status: "complete", fileName: file.name });
      await loadHistory();
    } catch (error) {
      const apiError =
        isRecord(error) &&
        isApiErrorCode(error.code) &&
        typeof error.message === "string"
          ? {
              code: error.code,
              message: error.message,
            }
          : {
              code: "INTERNAL_ERROR" as const,
              message:
                error instanceof Error
                  ? error.message
                  : "The document could not be processed.",
            };
      setProcessing({ status: "error", error: apiError });
    }
  }

  function openDocument(document: SavedDocument) {
    setCurrentDocument(document);
    setDocumentText(document.document_text ?? "");
    setDraft(document.analysis ?? null);
    setProcessing({ status: "idle" });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand-lockup" href="/" aria-label="Conclude AI home">
          <span className="brand-mark" aria-hidden="true">C.</span>
          <span className="brand-name">CONCLUDE <span>AI</span></span>
        </Link>
        <div className="topbar-center mono">DOCUMENT INTELLIGENCE / WORKBENCH</div>
        <StatusBadge />
      </header>

      <main className="main-content">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow mono"><span className="hero-index">FIELD NOTES / 001</span> ANALYSIS DESK</p>
            <h1>Read closer.<br /><span>Conclude clearly.</span></h1>
            <p className="hero-description">
              Turn dense documents into a sharp, structured point of view.
              Review the evidence. Refine the result.
            </p>
          </div>
          <div className="hero-aside">
            <span className="mono">BUILT FOR THE DETAILS</span>
            <p>Source-first analysis<br />Human-led refinement</p>
            <span className="hero-rule" />
          </div>
        </section>

        <section className="workbench" aria-label="Document analysis workbench">
          <FileUploadZone
            categories={categories}
            processing={processing}
            onUpload={uploadDocument}
          />
          <DraftViewer draft={draft} onChange={setDraft} />
          <ChatRefinementPanel
            key={currentDocument?.id ?? "empty-chat"}
            documentText={documentText}
            documentId={currentDocument?.id ?? null}
            draft={draft}
            onDraftChange={setDraft}
          />
        </section>

        <section className="history-section" aria-labelledby="history-title">
          <div className="history-header">
            <div>
              <p className="eyebrow mono">ARCHIVE / RECENT WORK</p>
              <h2 id="history-title">Saved documents</h2>
            </div>
            <span className="tag mono">{documents.length.toString().padStart(2, "0")} RECORDS</span>
          </div>
          {historyMessage ? (
            <p className="history-message" role="status">{historyMessage}</p>
          ) : documents.length === 0 ? (
            <div className="history-empty">Your saved analyses will appear here.</div>
          ) : (
            <div className="history-list">
              {documents.map((document, index) => {
                const category = categories.find((item) => item.id === document.category_id);
                const selected = document.id === currentDocument?.id;
                return (
                  <button
                    className={`history-row ${selected ? "selected" : ""}`}
                    type="button"
                    key={document.id}
                    onClick={() => openDocument(document)}
                  >
                    <span className="history-number mono">{String(index + 1).padStart(2, "0")}</span>
                    <span className="history-main">
                      <strong>{document.title || document.file_name}</strong>
                      <span className="mono">{document.file_name} · {document.file_type.toUpperCase()}</span>
                    </span>
                    <span className="history-category mono">{category?.name ?? "UNCATEGORIZED"}</span>
                    <span className="history-date mono">{formatDate(document.created_at)}</span>
                    <span className="history-arrow" aria-hidden="true">↗</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <footer className="page-footer mono">
          <span>CONCLUDE AI / PRIVATE WORKSPACE</span>
          <span>READ THE SOURCE. KEEP THE SIGNAL.</span>
        </footer>
      </main>
    </div>
  );
}
