"use client";

import { useRef, useState } from "react";
import type { Category, ProcessingState } from "@/types/conclude";

interface FileUploadZoneProps {
  categories: Category[];
  processing: ProcessingState;
  onUpload: (file: File, categoryId: string) => Promise<void>;
}

const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".md", ".txt"];

export default function FileUploadZone({
  categories,
  processing,
  onUpload,
}: FileUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [validationMessage, setValidationMessage] = useState("");
  const busy = ["validating", "extracting", "analyzing", "saving"].includes(
    processing.status,
  );
  const activeStage = {
    validating: -1,
    extracting: 0,
    analyzing: 1,
    saving: 2,
    complete: 3,
    idle: -1,
    error: -1,
  }[processing.status];

  function selectFile(nextFile: File | undefined) {
    setValidationMessage("");
    if (!nextFile) return;
    const extension = `.${nextFile.name.split(".").pop()?.toLowerCase() ?? ""}`;
    if (!ACCEPTED_EXTENSIONS.includes(extension)) {
      setFile(null);
      setValidationMessage("Accepted formats: PDF, DOCX, Markdown, TXT.");
      return;
    }
    if (nextFile.size === 0) {
      setFile(null);
      setValidationMessage("This file is empty.");
      return;
    }
    setFile(nextFile);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    selectFile(event.dataTransfer.files[0]);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationMessage("");
    if (!file || !categoryId) {
      setValidationMessage("Choose a document and a category to continue.");
      return;
    }
    await onUpload(file, categoryId);
  }

  return (
    <section className="panel upload-panel" aria-labelledby="upload-title">
      <div className="panel-heading">
        <div>
          <p className="eyebrow mono">01 / INTAKE</p>
          <h2 id="upload-title">New analysis</h2>
        </div>
        <span className="tag mono">DOC → DRAFT</span>
      </div>

      <form onSubmit={submit}>
        <div
          className={`drop-zone ${file ? "has-file" : ""}`}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label="Choose a document to upload"
        >
          <input
            ref={inputRef}
            className="visually-hidden"
            type="file"
            accept=".pdf,.docx,.md,.txt"
            onChange={(event) => selectFile(event.target.files?.[0])}
          />
          <span className="upload-mark" aria-hidden="true">＋</span>
          {file ? (
            <>
              <strong className="file-selected">{file.name}</strong>
              <span className="muted">{(file.size / 1024).toFixed(0)} KB · CLICK TO REPLACE</span>
            </>
          ) : (
            <>
              <strong>Drop a file here</strong>
              <span className="muted">or click to browse your files</span>
            </>
          )}
          <span className="mono file-formats">PDF / DOCX / MD / TXT</span>
        </div>

        <label className="field-label" htmlFor="document-category">DOCUMENT CATEGORY</label>
        <select
          id="document-category"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          required
        >
          <option value="">Select a category</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>

        {validationMessage && <p className="form-message" role="alert">{validationMessage}</p>}
        {processing.status === "error" && (
          <p className="form-message" role="alert">{processing.error.message}</p>
        )}
        {processing.status !== "idle" &&
          processing.status !== "error" &&
          processing.status !== "complete" && (
            <div className="processing-note" aria-live="polite">
              <span className="status-dot online" aria-hidden="true" />
              <span>
                {processing.status === "validating"
                  ? "Validating file"
                  : processing.status === "extracting"
                    ? "Sending source for extraction"
                    : processing.status === "analyzing"
                      ? "Building the structured analysis"
                      : "Saving document and analysis"}
              </span>
            </div>
          )}
        {activeStage >= 0 && (
          <ol className="processing-steps" aria-label="Document processing steps">
            {["OCR / EXTRACT", "LLM / ANALYZE", "SUPABASE / SAVE"].map(
              (label, index) => {
                const complete = processing.status === "complete" || index < activeStage;
                const active = processing.status !== "complete" && index === activeStage;
                return (
                  <li
                    className={complete ? "step-complete" : active ? "step-active" : ""}
                    key={label}
                  >
                    <span className="mono">{String(index + 1).padStart(2, "0")}</span>
                    <span>{label}</span>
                    <span className="mono step-state">
                      {complete ? "DONE" : active ? "RUNNING" : "QUEUED"}
                    </span>
                  </li>
                );
              },
            )}
          </ol>
        )}
        {processing.status === "complete" && (
          <p className="success-message" role="status">Analysis saved. Your draft is ready.</p>
        )}
        <button className="button button-primary upload-submit" type="submit" disabled={busy || categories.length === 0}>
          {busy ? "PROCESSING…" : "ANALYZE DOCUMENT"}
          <span aria-hidden="true">↗</span>
        </button>
        {categories.length === 0 && (
          <p className="muted small-note">Categories are unavailable. Check your Supabase configuration and policies.</p>
        )}
      </form>
    </section>
  );
}