"use client";

import { useState } from "react";
import type { AnalysisDraft } from "@/types/conclude";

interface DraftViewerProps {
  draft: AnalysisDraft | null;
  onChange: (draft: AnalysisDraft) => void;
}

const EMPTY_DRAFT: AnalysisDraft = {
  title: "",
  summary: "",
  keyPoints: [],
  entities: [],
  actionItems: [],
  risks: [],
  openQuestions: [],
};

function splitLines(value: string): string[] {
  return value.split("\n").map((line) => line.trim()).filter(Boolean);
}

export default function DraftViewer({ draft, onChange }: DraftViewerProps) {
  const [editing, setEditing] = useState(false);
  const [copyMessage, setCopyMessage] = useState("");
  const current = draft ?? EMPTY_DRAFT;

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(
        `${current.title}\n\n${current.summary}`,
      );
      setCopyMessage("DRAFT COPIED");
    } catch {
      setCopyMessage("CLIPBOARD UNAVAILABLE");
    }
    window.setTimeout(() => setCopyMessage(""), 2_500);
  }

  function update<K extends keyof AnalysisDraft>(
    key: K,
    value: AnalysisDraft[K],
  ) {
    onChange({ ...current, [key]: value });
  }

  return (
    <section className="panel draft-panel" aria-labelledby="draft-title">
      <div className="panel-heading draft-heading">
        <div>
          <p className="eyebrow mono">02 / WORKING DOCUMENT</p>
          <h2 id="draft-title">Analysis draft</h2>
        </div>
        <div className="draft-actions">
          <span className="tag mono">{draft ? "WORKING COPY" : "AWAITING SOURCE"}</span>
          {draft && (
            <>
              <button className="button button-quiet" type="button" onClick={copyDraft}>
                COPY
              </button>
              <button className="button button-outline" type="button" onClick={() => setEditing(!editing)}>
                {editing ? "DONE" : "EDIT DRAFT"}
              </button>
            </>
          )}
        </div>
      </div>

      {!draft ? (
        <div className="draft-empty">
          <span className="empty-index mono">A—01</span>
          <h3>No document in the workspace.</h3>
          <p>Upload a source file to generate a structured summary and analysis.</p>
        </div>
      ) : (
        <div className="draft-content">
          {editing ? (
            <label className="draft-title-editor">
              <span className="field-label">DOCUMENT TITLE</span>
              <input value={current.title} onChange={(event) => update("title", event.target.value)} />
            </label>
          ) : (
            <h3 className="document-title">{current.title}</h3>
          )}

          <div className="draft-section summary-section">
            <div className="section-title-row">
              <h3>Executive summary</h3>
              <span className="mono">01</span>
            </div>
            {editing ? (
              <textarea
                rows={5}
                value={current.summary}
                onChange={(event) => update("summary", event.target.value)}
                aria-label="Executive summary"
              />
            ) : (
              <p>{current.summary}</p>
            )}
          </div>

          <DraftList
            title="Key points"
            index="02"
            values={current.keyPoints}
            editing={editing}
            onChange={(value) => update("keyPoints", splitLines(value))}
          />
          <DraftList
            title="Action items"
            index="03"
            values={current.actionItems}
            editing={editing}
            onChange={(value) => update("actionItems", splitLines(value))}
          />
          <DraftList
            title="Risks & open questions"
            index="04"
            values={[...current.risks.map((item) => `Risk: ${item}`), ...current.openQuestions.map((item) => `Question: ${item}`)]}
            editing={editing}
            onChange={(value) => {
              const rows = splitLines(value);
              onChange({
                ...current,
                risks: rows.filter((row) => row.startsWith("Risk: ")).map((row) => row.slice(6)),
                openQuestions: rows.filter((row) => row.startsWith("Question: ")).map((row) => row.slice(10)),
              });
            }}
          />
          <div className="draft-section">
            <div className="section-title-row">
              <h3>Entities</h3>
              <span className="mono">05</span>
            </div>
            {editing ? (
              <textarea
                rows={Math.max(3, current.entities.length)}
                value={current.entities.map((entity) => `${entity.name} | ${entity.type}`).join("\n")}
                onChange={(event) =>
                  update(
                    "entities",
                    splitLines(event.target.value).map((line) => {
                      const [name, ...type] = line.split("|");
                      return { name: name.trim(), type: type.join("|").trim() };
                    }),
                  )
                }
                aria-label="Entities, one per line as name | type"
              />
            ) : current.entities.length === 0 ? (
              <p className="muted">No named entities identified.</p>
            ) : (
              <div className="entity-list">
                {current.entities.map((entity, index) => (
                  <span className="entity-chip" key={`${entity.name}-${index}`}>
                    <span>{entity.name}</span><span className="mono">{entity.type}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
          {copyMessage && <p className="inline-notice" role="status">{copyMessage}</p>}
        </div>
      )}
    </section>
  );
}

function DraftList({
  title,
  index,
  values,
  editing,
  onChange,
}: {
  title: string;
  index: string;
  values: string[];
  editing: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="draft-section">
      <div className="section-title-row">
        <h3>{title}</h3>
        <span className="mono">{index}</span>
      </div>
      {editing ? (
        <textarea
          rows={Math.max(3, values.length)}
          value={values.join("\n")}
          onChange={(event) => onChange(event.target.value)}
          aria-label={title}
        />
      ) : values.length > 0 ? (
        <ul className="draft-list">
          {values.map((value, row) => <li key={`${row}-${value}`}>{value}</li>)}
        </ul>
      ) : (
        <p className="muted">Nothing identified.</p>
      )}
    </div>
  );
}