import { useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import {
  Panel,
  dateLabel,
  submit,
  value,
  type Send,
  type Success,
} from "./forms.js";

export function KnowledgeView({
  state,
  send,
}: {
  state: CareerState;
  send: Send;
}) {
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Success["draft"]>();
  const [helper, setHelper] = useState<Success["helper"]>();
  const [exported, setExported] = useState(false);
  return (
    <div className="columns career-columns">
      <div className="stack">
        <Panel title="Knowledge entries">
          <div className="inline-actions">
            <button
              className="button secondary"
              onClick={async () => {
                setExported(!!(await send({ type: "exportCareer" })));
              }}
            >
              Export career records
            </button>
            <button
              className="button secondary"
              onClick={() => void send({ type: "revealCareerData" })}
            >
              Open local data folder
            </button>
          </div>
          {exported && (
            <p className="small" role="status">
              Career records exported.
            </p>
          )}
          <label>
            Search notes
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {state.knowledge
            .filter(({ subject, note }) =>
              `${subject} ${note}`.toLowerCase().includes(query.toLowerCase()),
            )
            .map((entry) => (
              <article className="entry" key={entry.id}>
                <h3>{entry.subject}</h3>
                <p>{entry.note}</p>
                <small>
                  {entry.kind} · {entry.provenance} ·{" "}
                  {dateLabel(entry.recordedAt)}
                </small>
                <button
                  className="button secondary"
                  onClick={() =>
                    void send({
                      type: "deleteRecord",
                      collection: "knowledge",
                      id: entry.id,
                    })
                  }
                >
                  Delete
                </button>
              </article>
            ))}
          {!state.knowledge.length && (
            <p className="small">
              Save source-backed research or a correction for future use.
            </p>
          )}
        </Panel>
        <Panel title="Career helper">
          <form
            onSubmit={submit(async (data) => {
              const response = await send({
                type: "askHelper",
                prompt: value(data, "prompt"),
              });
              setHelper(response?.helper);
            })}
          >
            <label>
              Ask about your records or propose an edit
              <textarea
                name="prompt"
                required
                maxLength={1200}
                placeholder="What applications are at the interview stage?"
              />
            </label>
            <button className="button secondary">Ask local model</button>
          </form>
          {helper?.text && <p>{helper.text}</p>}
          {helper?.rows && (
            <div className="proposal">
              {helper.rows.length
                ? helper.rows.map((line, index) => <p key={index}>{line}</p>)
                : "No matching records."}
            </div>
          )}
          {helper?.proposal && (
            <div className="proposal">
              <p>{helper.proposal.description}</p>
              <button
                className="button secondary"
                onClick={async () => {
                  if (
                    helper.proposal &&
                    (await send({
                      type: "applyHelper",
                      token: helper.proposal.token,
                    }))
                  )
                    setHelper({ text: "Change saved." });
                }}
              >
                Apply change
              </button>
              <button
                className="button secondary"
                onClick={() => setHelper(undefined)}
              >
                Discard
              </button>
            </div>
          )}
        </Panel>
        <Panel title="Draft correspondence">
          <form
            onSubmit={submit(async (data) => {
              const result = await send({
                type: "draftCorrespondence",
                situation: value(data, "situation"),
                useFacts: data.has("facts"),
                kind:
                  value(data, "kind") === "cover-letter"
                    ? "cover-letter"
                    : value(data, "kind") === "application-answer"
                      ? "application-answer"
                      : "email",
              });
              if (result?.draft) setDraft(result.draft);
            })}
          >
            <label>
              Draft type
              <select name="kind">
                <option value="email">Professional email</option>
                <option value="cover-letter">Cover letter</option>
                <option value="application-answer">Application answer</option>
              </select>
            </label>
            <label>
              Situation and relevant details
              <textarea name="situation" required maxLength={1800} />
            </label>
            <label className="check-label">
              <input type="checkbox" name="facts" /> Include verified
              professional facts
            </label>
            <button className="button secondary">Generate local draft</button>
          </form>
          {draft && (
            <div className="proposal" key={draft.subject + draft.body}>
              <label>
                Draft subject
                <input defaultValue={draft.subject} />
              </label>
              <label>
                Draft body
                <textarea defaultValue={draft.body} />
              </label>
              <small>
                {draft.skillDigest
                  ? `Skill revision ${draft.skillDigest.slice(0, 12)}`
                  : "Base correspondence guidance"}
              </small>
            </div>
          )}
        </Panel>
      </div>
      <Panel title="Add a note">
        <form
          onSubmit={submit(async (data) => {
            const kind =
              (["Research", "Observation", "Correction"] as const).find(
                (kind) => kind === value(data, "kind"),
              ) ?? "Research";
            await send({
              type: "saveKnowledge",
              note: {
                subject: value(data, "subject"),
                note: value(data, "note"),
                provenance: value(data, "source"),
                kind,
              },
            });
          })}
        >
          <label>
            Subject
            <input name="subject" required maxLength={160} />
          </label>
          <label>
            Type
            <select name="kind">
              <option>Research</option>
              <option>Observation</option>
              <option>Correction</option>
            </select>
          </label>
          <label>
            Source
            <input name="source" required maxLength={160} />
          </label>
          <label>
            Note
            <textarea name="note" required maxLength={8000} />
          </label>
          <button className="button primary">Save note</button>
        </form>
      </Panel>
    </div>
  );
}
