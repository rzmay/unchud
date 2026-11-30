import { useRef, useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import { Plus, Search } from "lucide-react";
import {
  defaultFilters,
  type Filters,
} from "../../../../packages/career/src/campaigns.js";
import {
  Panel,
  ResearchBrief,
  dateLabel,
  linksInBrief,
  split,
  value,
  type Send,
} from "./forms.js";

type Field = {
  key: keyof Filters;
  title: string;
  choices?: readonly string[];
  kind?: "list" | "multi" | "date" | "number" | "boolean" | "text" | "textarea";
};
const fieldGroups: { title: string; fields: Field[] }[] = [
  {
    title: "Role and work",
    fields: [
      { key: "roles", title: "Desired roles", kind: "list" },
      { key: "industries", title: "Industries", kind: "list" },
      { key: "responsibilities", title: "Responsibilities", kind: "list" },
      {
        key: "jobTypes",
        title: "Job types",
        choices: [
          "internship",
          "co-op",
          "full-time",
          "part-time",
          "contract",
          "temporary",
        ],
        kind: "multi",
      },
      { key: "seniority", title: "Seniority", kind: "list" },
      {
        key: "maxExperienceYears",
        title: "Maximum required experience (years)",
        kind: "number",
      },
    ],
  },
  {
    title: "Location and eligibility",
    fields: [
      { key: "preferredLocations", title: "Preferred locations", kind: "list" },
      {
        key: "acceptableLocations",
        title: "Acceptable locations",
        kind: "list",
      },
      { key: "excludedLocations", title: "Excluded locations", kind: "list" },
      {
        key: "workplace",
        title: "Work arrangement",
        choices: ["remote", "hybrid", "in-person"],
        kind: "multi",
      },
      {
        key: "relocation",
        title: "Relocation",
        choices: ["unspecified", "open", "unavailable"],
      },
      { key: "graduation", title: "Graduation requirements", kind: "list" },
      { key: "eligibility", title: "Eligibility", kind: "list" },
      { key: "authorization", title: "Work authorization", kind: "list" },
      {
        key: "sponsorship",
        title: "Sponsorship",
        choices: ["unspecified", "required", "unnecessary"],
      },
    ],
  },
  {
    title: "Dates and compensation",
    fields: [
      {
        key: "earliestStart",
        title: "Earliest employment start",
        kind: "date",
      },
      { key: "latestEnd", title: "Latest employment end", kind: "date" },
      {
        key: "maxPostingAgeDays",
        title: "Maximum posting age (days)",
        kind: "number",
      },
      { key: "deadlineFrom", title: "Deadline on or after", kind: "date" },
      { key: "deadlineThrough", title: "Deadline on or before", kind: "date" },
      { key: "minCompensation", title: "Minimum compensation", kind: "number" },
      {
        key: "preferredCompensation",
        title: "Preferred compensation",
        kind: "number",
      },
      { key: "maxCompensation", title: "Maximum compensation", kind: "number" },
      { key: "currency", title: "Currency code", kind: "text" },
      {
        key: "compensationUnit",
        title: "Compensation unit",
        choices: ["hour", "year", "month", "project"],
      },
      {
        key: "undisclosedCompensation",
        title: "Undisclosed compensation",
        choices: ["allow", "exclude", "review"],
      },
    ],
  },
  {
    title: "Qualifications and exclusions",
    fields: [
      {
        key: "requiredQualifications",
        title: "Required qualifications",
        kind: "list",
      },
      {
        key: "preferredQualifications",
        title: "Preferred qualifications",
        kind: "list",
      },
      { key: "preferredEmployers", title: "Preferred employers", kind: "list" },
      { key: "excludedEmployers", title: "Excluded employers", kind: "list" },
      { key: "excludedRoles", title: "Excluded roles", kind: "list" },
      { key: "excludedIndustries", title: "Excluded industries", kind: "list" },
      { key: "excludedKeywords", title: "Excluded keywords", kind: "list" },
      { key: "maxApplications", title: "Maximum applications", kind: "number" },
      {
        key: "allowResumeModification",
        title: "Allow resume modification",
        kind: "boolean",
      },
      {
        key: "resumeModificationInstructions",
        title: "Resume modification instructions",
        kind: "textarea",
      },
    ],
  },
];

function readFilters(form: HTMLFormElement, defaults: Filters) {
  const data = new FormData(form);
  const result = { ...defaults };
  for (const { fields } of fieldGroups) {
    for (const { key, kind } of fields) {
      const raw = value(data, key);
      const field =
        kind === "boolean"
          ? data.has(key)
          : kind === "multi"
            ? data.getAll(key)
            : kind === "list"
              ? split(raw)
              : kind === "number"
                ? raw === ""
                  ? null
                  : Number(raw)
                : kind === "date"
                  ? raw || null
                  : raw.trim();
      Object.assign(result, {
        [key]:
          key === "currency" && typeof field === "string"
            ? field.toUpperCase()
            : field,
      });
    }
  }
  return result;
}

export function Campaigns({
  state,
  send,
  openRuntime,
}: {
  state: CareerState;
  send: Send;
  openRuntime: () => void;
}) {
  const initial = state.campaigns[0];
  const [id, setId] = useState<string | undefined>(initial?.id);
  const [baseline, setBaseline] = useState(initial?.filters ?? defaultFilters);
  const [proposal, setProposal] = useState<{
    before: Filters;
    after: Filters;
  }>();
  const [prompt, setPrompt] = useState(initial?.researchPrompt ?? "");
  const [saved, setSaved] = useState("");
  const [prepared, setPrepared] = useState<{
    job: string;
    text: string;
    variantId?: string;
  }>();
  const [board, setBoard] = useState("");
  const [listingURLs, setListingURLs] = useState("");
  const [searchMethod, setSearchMethod] = useState("web");
  const touched = useRef(new Set<keyof Filters>());
  const form = useRef<HTMLFormElement>(null);
  const [revision, setRevision] = useState(0);
  const changed = proposal
    ? fieldGroups
        .flatMap(({ fields }) => fields)
        .filter(
          ({ key }) =>
            JSON.stringify(proposal.before[key]) !==
            JSON.stringify(proposal.after[key]),
        )
    : [];
  const openCampaign = (next?: (typeof state.campaigns)[number]) => {
    setId(next?.id);
    setBaseline(next?.filters ?? defaultFilters);
    setPrompt(next?.researchPrompt ?? "");
    touched.current.clear();
    setProposal(undefined);
    setSaved("");
    setRevision((count) => count + 1);
  };
  function currentFilters() {
    return form.current ? readFilters(form.current, baseline) : baseline;
  }
  function protectedKeys(filters: Filters) {
    return [...touched.current].filter((key) => {
      const value = filters[key];
      return (
        value !== "" &&
        value !== null &&
        (!Array.isArray(value) || value.length > 0)
      );
    });
  }
  const publicURLs = listingURLs.trim()
    ? [
        ...new Set(
          listingURLs
            .split(/\r?\n/)
            .map((url) => url.trim())
            .filter(Boolean),
        ),
      ]
    : linksInBrief(prompt);
  const source =
    searchMethod === "greenhouse"
      ? board.trim()
        ? { board: board.trim() }
        : undefined
      : publicURLs.length
        ? { urls: publicURLs }
        : undefined;

  async function save() {
    const filters = currentFilters();
    const reply = await send({
      type: "saveCampaign",
      id,
      campaign: { filters, researchPrompt: prompt },
      preserve: protectedKeys(filters),
    });
    if (reply?.campaign) {
      openCampaign(reply.campaign);
      setSaved("Campaign saved.");
    }
  }

  async function search() {
    if (!source) return;
    const filters = currentFilters();
    const researchPrompt = prompt;
    const preserve = protectedKeys(filters);
    const reply = !id
      ? await send({
          type: "startCampaign",
          campaign: { filters, researchPrompt },
          preserve,
          ...source,
        })
      : source.board !== undefined
        ? await send({
            type: "searchGreenhouse",
            id,
            filters,
            researchPrompt,
            board: source.board,
            preserve,
          })
        : await send({
            type: "searchPublicListings",
            id,
            filters,
            researchPrompt,
            urls: source.urls,
            preserve,
          });
    if (reply?.campaign) openCampaign(reply.campaign);
    if (reply?.run) setSaved("Search complete. See run history.");
  }

  return (
    <div className="columns career-columns">
      <div className="stack">
        <Panel
          title={
            state.campaigns.find((campaign) => campaign.id === id)?.name ??
            "New search"
          }
        >
          <ResearchBrief
            value={prompt}
            onChange={(text) => {
              setPrompt(text);
              setProposal(undefined);
            }}
          />
          <div className="inline-actions">
            <button
              className={source ? "button secondary" : "button primary"}
              onClick={() => void save()}
            >
              Save campaign
            </button>
            <button
              className={source ? "button primary" : "button secondary"}
              disabled={!source}
              onClick={() => void search()}
            >
              <Search size={14} /> Start search
            </button>
          </div>
          <p className="small">
            {source
              ? "Your brief and criteria stay on this device."
              : "Include a public careers link in your brief or choose a source below to search now."}
          </p>
          {saved && (
            <p className="small" role="status">
              {saved}
            </p>
          )}
          <details className="form-group">
            <summary>Search source</summary>
            <label>
              Source type
              <select
                value={searchMethod}
                onChange={(event) => setSearchMethod(event.target.value)}
              >
                <option value="web">
                  Public listing or company careers page
                </option>
                <option value="greenhouse">Greenhouse job board</option>
              </select>
            </label>
            {searchMethod === "web" ? (
              <label>
                Careers page or listing URLs
                <textarea
                  value={listingURLs}
                  onChange={(event) => setListingURLs(event.target.value)}
                  placeholder="One public HTTPS link per line"
                  maxLength={4010}
                />
              </label>
            ) : (
              <label>
                Greenhouse board name
                <input
                  value={board}
                  onChange={(event) => setBoard(event.target.value)}
                  placeholder="company-name"
                  maxLength={80}
                />
              </label>
            )}
          </details>
          <details className="form-group">
            <summary>Fine-tune criteria</summary>
            <div className="inline-actions">
              <button
                className="button secondary"
                disabled={!prompt.trim()}
                onClick={async () => {
                  const before = currentFilters();
                  const result = await send({
                    type: "interpretCampaign",
                    prompt,
                    filters: before,
                    preserve: protectedKeys(before),
                  });
                  if (result?.proposal)
                    setProposal({ before, after: result.proposal });
                }}
              >
                Fill empty criteria
              </button>
              <button className="button secondary" onClick={openRuntime}>
                Local AI settings
              </button>
            </div>
            {proposal && (
              <div className="proposal">
                <h3>Review suggested criteria</h3>
                {changed.length ? (
                  <dl className="metrics">
                    {changed.map(({ key, title }) => (
                      <div key={key}>
                        <dt>{title}</dt>
                        <dd>
                          {show(proposal.before[key])} →{" "}
                          {show(proposal.after[key])}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="small">
                    There are no additional criteria to fill.
                  </p>
                )}
                <div className="inline-actions">
                  <button
                    className="button primary"
                    disabled={!changed.length}
                    onClick={() => {
                      setBaseline(proposal.after);
                      setProposal(undefined);
                      setRevision((count) => count + 1);
                    }}
                  >
                    Use these criteria
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => setProposal(undefined)}
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
            <form
              ref={form}
              key={revision}
              onSubmit={(event) => event.preventDefault()}
              onChange={(event) => {
                setProposal(undefined);
                const target = event.target;
                if (
                  target instanceof HTMLElement &&
                  "name" in target &&
                  typeof target.name === "string" &&
                  Object.hasOwn(defaultFilters, target.name)
                )
                  touched.current.add(target.name as keyof Filters);
              }}
            >
              {fieldGroups.map(({ title, fields }, index) => (
                <details key={title} className="form-group" open={index === 0}>
                  <summary>{title}</summary>
                  <div className="input-grid">
                    {fields.map((field) => (
                      <FilterField
                        key={field.key}
                        field={field}
                        current={baseline[field.key]}
                      />
                    ))}
                  </div>
                </details>
              ))}
            </form>
            {id && (
              <button
                className="button secondary"
                onClick={async () => {
                  if (
                    await send({
                      type: "createRun",
                      id,
                      researchPrompt: prompt,
                      filters: currentFilters(),
                    })
                  )
                    setSaved("Criteria recorded in run history.");
                }}
              >
                Record criteria only
              </button>
            )}
          </details>
        </Panel>
      </div>
      <div className="stack">
        <Panel title="Saved campaigns">
          <button className="button secondary" onClick={() => openCampaign()}>
            <Plus size={14} /> New campaign
          </button>
          <div className="entry-list">
            {state.campaigns.map((campaign) => (
              <button
                key={campaign.id}
                className="entry link-row"
                aria-pressed={id === campaign.id}
                onClick={() => openCampaign(campaign)}
              >
                <strong>{campaign.name}</strong>
                <small>{dateLabel(campaign.updatedAt)}</small>
              </button>
            ))}
          </div>
          {!state.campaigns.length && (
            <p className="small">Your saved campaigns will appear here.</p>
          )}
        </Panel>
        <Panel title="Run history">
          {state.runs.length ? (
            <div className="entry-list">
              {state.runs.map((run) => (
                <details key={run.id} className="entry">
                  <summary>{run.name ?? run.campaignName}</summary>
                  <small>
                    {dateLabel(run.createdAt)}
                    {run.name && ` · ${run.campaignName}`}
                    {run.search && ` · ${run.search.total} postings`}
                  </small>
                  {run.search?.notes?.map((note) => (
                    <p className="small" key={note}>
                      {note}
                    </p>
                  ))}
                  {run.researchPrompt && (
                    <details>
                      <summary>Research brief</summary>
                      <p>{run.researchPrompt}</p>
                    </details>
                  )}
                  {run.search?.results.map((job) => (
                    <article className="entry" key={job.id}>
                      <h3>{job.title}</h3>
                      <small>
                        {job.employer} · {job.location} · {job.verdict} · score{" "}
                        {job.score}
                      </small>
                      <p>{job.reasons.join(" · ")}</p>
                      {job.discoveredOn && (
                        <small>
                          Found on {new URL(job.discoveredOn).hostname}
                        </small>
                      )}
                      <button
                        className="button secondary"
                        onClick={() =>
                          void send({ type: "openJobSource", id: job.id })
                        }
                      >
                        Open listing or apply manually
                      </button>
                      {job.verdict !== "excluded" && (
                        <button
                          className="button secondary"
                          onClick={async () => {
                            const result = await send({
                              type: "prepareCampaignResume",
                              runId: run.id,
                              jobId: job.id,
                            });
                            if (result?.variant)
                              setPrepared({
                                job: job.id,
                                text: "Resume variant saved.",
                                variantId: result.variant.id,
                              });
                            if (result?.recommendedOriginal)
                              setPrepared({
                                job: job.id,
                                text: `Reuse original: ${result.recommendedOriginal.name}`,
                              });
                          }}
                        >
                          Prepare resume
                        </button>
                      )}
                      {prepared?.job === job.id && (
                        <p className="small" role="status">
                          {prepared.text}
                          {prepared.variantId && (
                            <button
                              className="button secondary"
                              onClick={() =>
                                void send({
                                  type: "viewVariant",
                                  id: prepared.variantId!,
                                })
                              }
                            >
                              {" "}
                              Open PDF
                            </button>
                          )}
                        </p>
                      )}
                    </article>
                  ))}
                  <details>
                    <summary>Saved filters</summary>
                    <pre>{JSON.stringify(run.filters, null, 2)}</pre>
                  </details>
                </details>
              ))}
            </div>
          ) : (
            <p className="small">Start a search to see its results here.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

function show(item: Filters[keyof Filters]) {
  return Array.isArray(item)
    ? item.join(", ") || "None"
    : String(item ?? "None");
}

function FilterField({
  field,
  current,
}: {
  field: Field;
  current: Filters[keyof Filters];
}) {
  const { key, title, kind, choices } = field;
  if (kind === "boolean")
    return (
      <label className="check-label">
        <input type="checkbox" name={key} defaultChecked={current === true} />
        {title}
      </label>
    );
  if (kind === "multi")
    return (
      <div className="multi">
        <span>{title}</span>
        {choices?.map((option) => (
          <label key={option} className="check-label">
            <input
              type="checkbox"
              name={key}
              defaultChecked={
                Array.isArray(current) && (current as string[]).includes(option)
              }
              value={option}
            />
            {option}
          </label>
        ))}
      </div>
    );
  return (
    <label>
      {title}
      {choices ? (
        <select name={key} defaultValue={String(current)}>
          {choices.map((choice) => (
            <option key={choice}>{choice}</option>
          ))}
        </select>
      ) : kind === "textarea" ? (
        <textarea
          name={key}
          maxLength={4000}
          defaultValue={String(current ?? "")}
        />
      ) : (
        <input
          name={key}
          type={kind === "date" || kind === "number" ? kind : "text"}
          defaultValue={
            Array.isArray(current) ? current.join(", ") : String(current ?? "")
          }
          placeholder={
            kind === "list" ? "Separate items with commas" : undefined
          }
          min={kind === "number" ? 0 : undefined}
          step={kind === "number" ? "any" : undefined}
          maxLength={key === "currency" ? 3 : undefined}
        />
      )}
    </label>
  );
}
