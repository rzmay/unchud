import { ResumeGenerator } from "./resume-generator.js";
import { useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import { Plus, ShieldCheck } from "lucide-react";
import { Panel, dateLabel, submit, value, type Send } from "./forms.js";

function ResumeOriginals({ state, send }: { state: CareerState; send: Send }) {
  const [selected, setSelected] = useState("");
  const resume = state.resumes.find(({ id }) => id === selected);
  return (
    <div className="columns career-columns">
      <Panel title="Resume originals">
        <button
          className="button primary"
          onClick={async () => {
            const result = await send({ type: "importResume" });
            if (result?.state?.resumes[0])
              setSelected(result.state.resumes[0].id);
          }}
        >
          <Plus size={14} /> Import original
        </button>
        <div className="entry-list">
          {state.resumes.map((item) => (
            <button
              key={item.id}
              className="entry link-row"
              aria-pressed={selected === item.id}
              onClick={() => setSelected(item.id)}
            >
              <strong>{item.name}</strong>
              <small>
                {(item.bytes / 1000).toFixed(0)} KB ·{" "}
                {dateLabel(item.importedAt)}
              </small>
            </button>
          ))}
        </div>
        {!state.resumes.length && (
          <p className="small">
            Import a PDF, DOCX, text, Markdown, or LaTeX file.
          </p>
        )}
      </Panel>
      {resume && (
        <Panel title={resume.name}>
          <p className="small">
            <ShieldCheck size={15} /> Original stored with SHA-256
          </p>
          <small>{resume.digest}</small>
          <form
            key={resume.id}
            onSubmit={submit(async (data) => {
              await send({
                type: "resumeNotes",
                id: resume.id,
                notes: value(data, "notes"),
              });
            })}
          >
            <label>
              Notes
              <textarea
                name="notes"
                maxLength={16000}
                defaultValue={resume.notes}
              />
            </label>
            <div className="inline-actions">
              <button className="button secondary">Save notes</button>
              <button
                className="button secondary"
                type="button"
                onClick={async () => {
                  if (await send({ type: "removeResume", id: resume.id }))
                    setSelected("");
                }}
              >
                Remove copy
              </button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );
}

export function Resumes({ state, send }: { state: CareerState; send: Send }) {
  const [view, setView] = useState("originals");
  return (
    <>
      <div
        className="inline-actions tabs"
        role="group"
        aria-label="Resume workflow"
      >
        <button
          className="button secondary"
          aria-pressed={view === "originals"}
          onClick={() => setView("originals")}
        >
          Originals
        </button>
        <button
          className="button secondary"
          aria-pressed={view === "generate"}
          onClick={() => setView("generate")}
        >
          Generate and export
        </button>
      </div>
      {view === "originals" ? (
        <ResumeOriginals state={state} send={send} />
      ) : (
        <ResumeGenerator state={state} send={send} />
      )}
    </>
  );
}
