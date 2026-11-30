import { useRef, useState } from "react";
import {
  emptyPortfolio,
  type PortfolioInput,
  type PortfolioItem,
} from "../../../../packages/career/src/portfolio.js";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import { Panel, split, submit, value, type Send } from "./forms.js";

const types: PortfolioInput["kind"][] = [
  "Project",
  "Product",
  "Employment",
  "Research",
  "Education",
  "Accomplishment",
];
const short = [
  ["name", "Name"],
  ["organization", "Organization"],
  ["summary", "Short description"],
  ["duration", "Duration"],
  ["start", "Start (YYYY or YYYY-MM)"],
  ["end", "End (YYYY, YYYY-MM, or present)"],
  ["collaborators", "Collaborators"],
] as const;
const long = [
  ["description", "Extended description"],
  ["responsibilities", "Responsibilities"],
  ["achievements", "Outcomes and accomplishments"],
  ["notes", "Notes"],
] as const;

export function Portfolio({ state, send }: { state: CareerState; send: Send }) {
  const [selected, setSelected] = useState<PortfolioItem>();
  const [draft, setDraft] = useState<PortfolioInput>(emptyPortfolio);
  const [original, setOriginal] = useState("");
  const [revision, setRevision] = useState(0);
  const [image, setImage] = useState("");
  const [saved, setSaved] = useState(false);
  const originalInput = useRef<HTMLTextAreaElement>(null);
  const change = (item?: PortfolioItem) => {
    setSelected(item);
    setDraft(item ?? emptyPortfolio);
    setOriginal(item?.original ?? "");
    setImage("");
    setRevision((next) => next + 1);
    setSaved(false);
  };
  return (
    <div className="columns career-columns">
      <div className="stack">
        <Panel title={selected ? "Edit career record" : "New career record"}>
          <label>
            Original notes
            <textarea
              ref={originalInput}
              value={original}
              onChange={(event) => setOriginal(event.target.value)}
              maxLength={8000}
            />
          </label>
          <button
            className="button secondary"
            disabled={original.trim().length < 5}
            onClick={async () => {
              const result = await send({
                type: "structurePortfolio",
                original,
              });
              if (result?.portfolioDraft) {
                setDraft(result.portfolioDraft);
                setRevision((previous) => previous + 1);
              }
            }}
          >
            Organize notes locally
          </button>
          <form
            key={revision}
            className="separated"
            onSubmit={submit(async (data) => {
              const record: PortfolioInput = {
                ...emptyPortfolio,
                kind:
                  types.find((kind) => kind === value(data, "kind")) ??
                  "Project",
                name: value(data, "name"),
                skills: split(value(data, "skills")),
                links: value(data, "links")
                  .split(/\n/)
                  .map((link) => link.trim())
                  .filter(Boolean),
              };
              for (const [key] of [...short, ...long])
                record[key] = value(data, key);
              const reply = await send({
                type: "savePortfolio",
                id: selected?.id,
                record,
                original,
              });
              if (reply?.state) {
                change(
                  reply.state.portfolio.find(({ id }) => id === selected?.id) ??
                    reply.state.portfolio[0],
                );
                setSaved(true);
              }
            })}
          >
            <div className="input-grid">
              <label>
                Type
                <select name="kind" defaultValue={draft.kind}>
                  {types.map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </select>
              </label>
              {short.map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    name={key}
                    required={key === "name"}
                    maxLength={280}
                    defaultValue={draft[key]}
                  />
                </label>
              ))}
            </div>
            <label>
              Technologies and skills
              <input
                name="skills"
                defaultValue={draft.skills.join(", ")}
                placeholder="Separate items with commas"
              />
            </label>
            {long.map(([key, label]) => (
              <label key={key}>
                {label}
                <textarea
                  name={key}
                  defaultValue={draft[key]}
                  maxLength={6000}
                />
              </label>
            ))}
            <label>
              Related links
              <textarea
                name="links"
                defaultValue={draft.links.join("\n")}
                placeholder="One URL per line"
              />
            </label>
            <button className="button primary">Save career record</button>
            {saved && (
              <p className="small" role="status">
                Career record saved.
              </p>
            )}
          </form>
        </Panel>
      </div>
      <div className="stack">
        <Panel title="Portfolio and experience">
          <div className="inline-actions">
            <button className="button secondary" onClick={() => change()}>
              New record
            </button>
            <button
              className="button secondary"
              onClick={() => void send({ type: "exportMaster" })}
            >
              Export master career record
            </button>
          </div>
          {!state.portfolio.length && (
            <p className="small">
              Save a project, role, or accomplishment to use in profiles and
              resumes.
            </p>
          )}
          {state.portfolio.map((item) => (
            <button
              className="entry link-row"
              type="button"
              key={item.id}
              aria-pressed={selected?.id === item.id}
              onClick={() => change(item)}
            >
              <strong>{item.name}</strong>
              <small>
                {item.kind}
                {item.organization && ` · ${item.organization}`}
              </small>
            </button>
          ))}
        </Panel>
        {selected && (
          <Panel title="Supporting materials">
            <p className="small">{selected.provenance}</p>
            <button
              className="button secondary"
              onClick={() =>
                void send({ type: "attachCareerMedia", recordId: selected.id })
              }
            >
              Attach image or document
            </button>
            {state.media
              .filter((entry) => entry.recordId === selected.id)
              .map((entry) => (
                <button
                  type="button"
                  className="entry link-row"
                  key={entry.id}
                  onClick={async () => {
                    const result = await send({
                      type: "viewCareerMedia",
                      id: entry.id,
                    });
                    if (result?.mediaPreview) setImage(result.mediaPreview);
                  }}
                >
                  {entry.name}
                </button>
              ))}
            {image && (
              <img
                className="career-media"
                src={image}
                alt="Selected supporting material"
              />
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
