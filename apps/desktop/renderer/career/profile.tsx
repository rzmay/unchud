import { Portfolio } from "./portfolio.js";
import { KnowledgeView } from "./knowledge.js";
import { ProfileCreation, WritingStyle } from "./profile-creation.js";
import { useRef, useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import { Search } from "lucide-react";
import { Panel, dateLabel, submit, value, type Send } from "./forms.js";

const sections = {
  facts: "Verified facts",
  portfolio: "Portfolio",
  answers: "Saved answers",
  sources: "Profile sources",
  writing: "Writing style",
  notes: "Notes and drafts",
} as const;

export function Profile({
  state,
  send,
  openResumes,
  openAccounts,
}: {
  state: CareerState;
  send: Send;
  openResumes: () => void;
  openAccounts: () => void;
}) {
  const [tab, setTab] = useState<keyof typeof sections>("facts");
  return (
    <>
      <div
        className="inline-actions tabs"
        role="group"
        aria-label="Applicant profile sections"
      >
        {(Object.keys(sections) as (keyof typeof sections)[]).map((option) => (
          <button
            key={option}
            aria-pressed={tab === option}
            className="button secondary"
            onClick={() => setTab(option)}
          >
            {sections[option]}
          </button>
        ))}
      </div>
      {tab === "facts" && (
        <>
          <Facts state={state} send={send} />
          <Panel title="Resume evidence">
            {state.resumes.map((resume) => (
              <article className="entry" key={resume.id}>
                <h3>{resume.name}</h3>
                {resume.notes && <p>{resume.notes}</p>}
                {[".txt", ".md"].includes(resume.format) && (
                  <button
                    className="button secondary"
                    onClick={() =>
                      void send({ type: "extractResume", id: resume.id })
                    }
                  >
                    Suggest facts from this resume
                  </button>
                )}
              </article>
            ))}
            <button className="button secondary" onClick={openResumes}>
              Open resumes
            </button>
          </Panel>
        </>
      )}
      {tab === "portfolio" && <Portfolio state={state} send={send} />}
      {tab === "answers" && <Answers state={state} send={send} />}
      {tab === "sources" && <Sources state={state} send={send} />}
      {tab === "writing" && (
        <>
          <div className="inline-actions">
            <button className="button secondary" onClick={openAccounts}>
              Google connection settings
            </button>
          </div>
          <WritingStyle saved={state.writing} send={send} />
        </>
      )}
      {tab === "notes" && <KnowledgeView state={state} send={send} />}
    </>
  );
}

const categories = [
  "Contact",
  "Education",
  "Experience",
  "Skill",
  "Project",
  "Certification",
  "Publication",
  "Other",
] as const;
function Facts({ state, send }: { state: CareerState; send: Send }) {
  const [edit, setEdit] = useState<(typeof state.facts)[number]>();
  const [query, setQuery] = useState("");
  const editForm = useRef<HTMLFormElement>(null);
  return (
    <div className="columns career-columns">
      <Panel title="Fact bank">
        <label>
          Search facts
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {state.facts
          .filter(({ label, value }) =>
            `${label} ${value}`.toLowerCase().includes(query.toLowerCase()),
          )
          .map((fact) => (
            <article className="entry" key={fact.id}>
              <h3>{fact.label}</h3>
              <p>{fact.value}</p>
              <small>
                {fact.category} · {fact.source} ·{" "}
                {fact.verified ? "Verified" : "Needs review"}
              </small>
              <div className="inline-actions">
                {!fact.verified &&
                  state.facts.some(
                    (prior) =>
                      prior.verified &&
                      prior.category === fact.category &&
                      prior.label.toLowerCase() === fact.label.toLowerCase() &&
                      prior.value !== fact.value,
                  ) && (
                    <span className="small" role="status">
                      Conflicts with an existing verified fact
                    </span>
                  )}
                {!fact.verified && (
                  <button
                    className="button secondary"
                    onClick={() =>
                      void send({ type: "verifyFact", id: fact.id })
                    }
                  >
                    Verify fact
                  </button>
                )}
                <button
                  className="button secondary"
                  onClick={() => setEdit(fact)}
                >
                  Edit
                </button>
                <button
                  className="button secondary"
                  onClick={() =>
                    void send({
                      type: "deleteRecord",
                      collection: "facts",
                      id: fact.id,
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        {!state.facts.length && (
          <p className="small">
            Add facts you want to reuse across applications.
          </p>
        )}
      </Panel>
      <Panel title={edit ? "Edit fact" : "Add a fact"}>
        <form
          ref={editForm}
          key={edit?.id ?? "new"}
          onSubmit={submit(async (data) => {
            const category =
              categories.find((type) => type === value(data, "category")) ??
              "Other";
            const response = await send({
              type: "saveFact",
              id: edit?.id,
              fact: {
                label: value(data, "label"),
                value: value(data, "value"),
                category,
              },
              source: value(data, "source") || undefined,
            });
            if (response) {
              setEdit(undefined);
              editForm.current?.reset();
            }
          })}
        >
          <label>
            Fact label
            <input
              name="label"
              required
              maxLength={160}
              defaultValue={edit?.label}
            />
          </label>
          <label>
            Category
            <select name="category" defaultValue={edit?.category ?? "Other"}>
              {categories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            Details
            <textarea
              name="value"
              required
              maxLength={8000}
              defaultValue={edit?.value}
            />
          </label>
          <label>
            Import source, if unverified
            <input
              name="source"
              maxLength={160}
              defaultValue={edit && !edit.verified ? edit.source : ""}
            />
          </label>
          <div className="inline-actions">
            <button className="button primary">Save fact</button>
            {edit && (
              <button
                type="button"
                className="button secondary"
                onClick={() => setEdit(undefined)}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </Panel>
    </div>
  );
}

const kinds = ["text", "yes-no", "number", "date"] as const;
function Answers({ state, send }: { state: CareerState; send: Send }) {
  const [edit, setEdit] = useState<(typeof state.answers)[number]>();
  const [query, setQuery] = useState("");
  const editForm = useRef<HTMLFormElement>(null);
  return (
    <div className="columns career-columns">
      <Panel title="Saved answers">
        <label>
          Search answers
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {state.answers
          .filter(({ question, answer }) =>
            `${question} ${answer}`.toLowerCase().includes(query.toLowerCase()),
          )
          .map((entry) => (
            <article key={entry.id} className="entry">
              <h3>{entry.question}</h3>
              <p>{entry.answer}</p>
              <small>
                {entry.scope || "Universal"} · {entry.kind}
              </small>
              <div className="inline-actions">
                <button
                  className="button secondary"
                  onClick={() => setEdit(entry)}
                >
                  Edit
                </button>
                <button
                  className="button secondary"
                  onClick={() =>
                    void send({
                      type: "deleteRecord",
                      collection: "answers",
                      id: entry.id,
                    })
                  }
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
      </Panel>
      <Panel title={edit ? "Edit saved answer" : "Add an answer"}>
        <form
          ref={editForm}
          key={edit?.id ?? "new"}
          onSubmit={submit(async (data) => {
            const response = await send({
              type: "saveAnswer",
              id: edit?.id,
              answer: {
                question: value(data, "question"),
                answer: value(data, "answer"),
                kind:
                  kinds.find((kind) => kind === value(data, "kind")) ?? "text",
                scope: value(data, "scope"),
              },
            });
            if (response) {
              setEdit(undefined);
              editForm.current?.reset();
            }
          })}
        >
          <label>
            Question
            <input
              name="question"
              required
              maxLength={8000}
              defaultValue={edit?.question}
            />
          </label>
          <label>
            Answer
            <textarea
              name="answer"
              required
              maxLength={8000}
              defaultValue={edit?.answer}
            />
          </label>
          <label>
            Answer type
            <select name="kind" defaultValue={edit?.kind}>
              {kinds.map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </label>
          <label>
            Employer or role scope
            <input name="scope" maxLength={160} defaultValue={edit?.scope} />
          </label>
          <button className="button primary">Save answer</button>
          {edit && (
            <button
              type="button"
              className="button secondary"
              onClick={() => setEdit(undefined)}
            >
              Cancel edit
            </button>
          )}
        </form>
      </Panel>
    </div>
  );
}

const services = {
  github: "GitHub",
  linkedin: "LinkedIn",
  handshake: "Handshake",
  website: "Website",
};
function Sources({ state, send }: { state: CareerState; send: Send }) {
  return (
    <div className="columns career-columns">
      <div className="stack">
        <Panel title="Connection queue">
          {!state.sources.length && (
            <p className="small">
              Add a website or scan profile text for links.
            </p>
          )}
          {state.sources.map((source) => (
            <article className="entry" key={source.url}>
              <h3>
                {services[source.platform]}{" "}
                <span className="state">· {source.status}</span>
              </h3>
              <code>{source.url}</code>
              <small>
                Found in {source.discoveredFrom}
                {source.lastRefreshed &&
                  ` · refreshed ${dateLabel(source.lastRefreshed)}`}
              </small>
              {(source.platform === "linkedin" ||
                source.platform === "handshake") && (
                <p className="small">
                  Import a profile export or paste its text.
                </p>
              )}
              <div className="inline-actions">
                {source.status === "connected" ? (
                  <>
                    {(source.platform === "website" ||
                      source.platform === "github") && (
                      <button
                        className="button secondary"
                        onClick={() =>
                          void send({ type: "refreshSource", url: source.url })
                        }
                      >
                        Refresh public pages
                      </button>
                    )}
                    <button
                      className="button secondary"
                      onClick={() =>
                        void send({
                          type: "sourceState",
                          url: source.url,
                          status: "pending",
                        })
                      }
                    >
                      Disconnect
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="button secondary"
                      onClick={() =>
                        void send({
                          type: "sourceState",
                          url: source.url,
                          status: "connected",
                        })
                      }
                    >
                      Confirm ownership
                    </button>
                    {source.status === "pending" && (
                      <button
                        className="button secondary"
                        onClick={() =>
                          void send({
                            type: "sourceState",
                            url: source.url,
                            status: "deferred",
                          })
                        }
                      >
                        Defer
                      </button>
                    )}
                    {source.status !== "dismissed" && (
                      <button
                        className="button secondary"
                        onClick={() =>
                          void send({
                            type: "sourceState",
                            url: source.url,
                            status: "dismissed",
                          })
                        }
                      >
                        Dismiss
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          ))}
        </Panel>
        {state.snapshots.length > 0 && (
          <Panel title="Source history">
            {state.snapshots.map((item) => (
              <article className="entry" key={item.url + item.digest}>
                <h3>{item.title || item.url}</h3>
                <small>
                  {item.url} · {dateLabel(item.fetchedAt)}
                </small>
                <button
                  className="button secondary"
                  onClick={() =>
                    void send({
                      type: "extractProfileSnapshot",
                      url: item.url,
                      digest: item.digest,
                    })
                  }
                >
                  Suggest facts locally
                </button>
              </article>
            ))}
          </Panel>
        )}
      </div>
      <div className="stack">
        <ProfileCreation state={state} send={send} />
        <Panel title="Review profile text">
          <form
            onSubmit={submit(async (data) => {
              await send({
                type: "discoverSources",
                text: value(data, "text"),
              });
            })}
          >
            <label>
              Resume or profile text
              <textarea name="text" required maxLength={65000} />
            </label>
            <div className="inline-actions">
              <button className="button secondary">
                <Search size={14} /> Find links
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={(event) => {
                  if (event.currentTarget.form) {
                    const text = value(
                      new FormData(event.currentTarget.form),
                      "text",
                    )
                      .trim()
                      .slice(0, 7000);
                    if (text) void send({ type: "extractProfileText", text });
                  }
                }}
              >
                Suggest facts locally
              </button>
            </div>
            <p className="small">
              Review suggested facts in the fact bank before verifying them.
            </p>
          </form>
        </Panel>
      </div>
    </div>
  );
}
