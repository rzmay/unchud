import { useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import { FileText, Layers3, Search, ShieldCheck } from "lucide-react";
import type { Stage } from "../../../../packages/career/src/skills.js";
import {
  Panel,
  dateLabel,
  submit,
  value,
  type Send,
  type Success,
} from "./forms.js";

const stageNames: Record<Stage, string> = {
  "runtime-check": "Runtime check",
  profile: "Profile review",
  "job-evaluation": "Job evaluation",
  resume: "Resume",
  correspondence: "Correspondence",
  "cover-letter": "Cover letter",
  interview: "Interview",
};
export function Skills({ state, send }: { state: CareerState; send: Send }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [target, setTarget] = useState<Stage>("correspondence");
  const [options, setOptions] = useState<Success["skillOptions"]>();
  const [preview, setPreview] = useState<Success["skillPreview"]>();
  const [path, setPath] = useState("");
  const installed = state.skills.filter((skill) => {
    const active =
      skill.current &&
      (skill.preference === "enabled" ||
        (skill.preference === "default" && skill.baseline));
    const match = `${skill.name} ${skill.publisher} ${stageNames[skill.stage]}`
      .toLowerCase()
      .includes(query.toLowerCase());
    const recommended = state.recommendations.some(({ id }) => id === skill.id);
    return (
      match &&
      (filter === "all" ||
        (filter === "installed" && skill.current) ||
        (filter === "available" && !skill.current) ||
        (filter === "enabled" && active) ||
        (filter === "disabled" && !active) ||
        (filter === "baseline" && skill.baseline) ||
        (filter === "recommended" && recommended) ||
        (filter === "updates" &&
          skill.current &&
          skill.available &&
          skill.available !== skill.current.commit))
    );
  });
  return (
    <div className="columns career-columns">
      <Panel title="Skill library">
        <label className="check-label">
          <input
            type="checkbox"
            checked={state.automaticSkillUpdates}
            onChange={(event) =>
              void send({
                type: "automaticSkillUpdates",
                enabled: event.target.checked,
              })
            }
          />{" "}
          Install compatible instruction updates automatically
        </label>
        <div className="input-grid">
          <label>
            Search skills
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label>
            Show
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              {[
                "all",
                "installed",
                "available",
                "enabled",
                "disabled",
                "baseline",
                "recommended",
                "updates",
              ].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
        </div>
        {installed.map((skill) => {
          const reason = state.recommendations.find(
            ({ id }) => id === skill.id,
          )?.reason;
          return (
            <article key={skill.id} className="entry">
              <h3>{skill.name}</h3>
              <p>{skill.description}</p>
              <small>
                {skill.publisher} · {stageNames[skill.stage]} ·{" "}
                {skill.current
                  ? (skill.current.commit?.slice(0, 10) ??
                    skill.current.digest.slice(0, 10))
                  : "Available"}
                {skill.checkedAt && ` · checked ${dateLabel(skill.checkedAt)}`}
              </small>
              {skill.source && (
                <small>
                  github.com/{skill.source.owner}/{skill.source.repository}/
                  {skill.source.path}
                </small>
              )}
              {reason && <small>{reason}</small>}
              {skill.source && (
                <button
                  className="button secondary"
                  onClick={() =>
                    void send({ type: "openSkillSource", id: skill.id })
                  }
                >
                  View upstream source
                </button>
              )}

              {skill.updateError && (
                <p className="small">{skill.updateError}</p>
              )}
              {skill.source && skill.current && (
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={skill.autoUpdate !== false}
                    onChange={(event) =>
                      void send({
                        type: "skillAutomaticUpdate",
                        id: skill.id,
                        enabled: event.target.checked,
                      })
                    }
                  />{" "}
                  Automatic updates for this skill
                </label>
              )}
              {skill.current && (
                <details>
                  <summary>View installed instructions</summary>
                  <pre>{skill.current.instructions}</pre>
                </details>
              )}
              <div className="inline-actions">
                {skill.current && (
                  <label className="compact-label">
                    Activation
                    <select
                      value={skill.preference}
                      onChange={(event) => {
                        const preference = (
                          ["default", "enabled", "disabled"] as const
                        ).find((item) => item === event.target.value);
                        if (preference)
                          void send({
                            type: "skillPreference",
                            id: skill.id,
                            preference,
                          });
                      }}
                    >
                      <option value="default">Default</option>
                      <option value="enabled">Enable</option>
                      <option value="disabled">Disable</option>
                    </select>
                  </label>
                )}
                {skill.source && (
                  <button
                    className="button secondary"
                    onClick={async () => {
                      const response = await send({
                        type: "previewSkillUpdate",
                        id: skill.id,
                      });
                      if (response?.skillPreview)
                        setPreview(response.skillPreview);
                    }}
                  >
                    {skill.current
                      ? "Review upstream version"
                      : "Review for installation"}
                  </button>
                )}
                {skill.source && skill.current && (
                  <button
                    className="button secondary"
                    onClick={() =>
                      void send({
                        type: "skillPin",
                        id: skill.id,
                        pinned: !skill.pinned,
                      })
                    }
                  >
                    {skill.pinned ? "Unpin" : "Pin version"}
                  </button>
                )}
                {skill.previous && (
                  <button
                    className="button secondary"
                    onClick={() =>
                      void send({ type: "rollBackSkill", id: skill.id })
                    }
                  >
                    Roll back
                  </button>
                )}
                {skill.current && !skill.id.startsWith("bundled/") && (
                  <button
                    className="button secondary"
                    onClick={() =>
                      void send({ type: "removeSkill", id: skill.id })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {!installed.length && (
          <p className="small">No skills match this view.</p>
        )}
      </Panel>
      <div className="stack">
        <Panel title="Add a skill">
          <label>
            Task
            <select
              value={target}
              onChange={(event) => {
                const selected = (Object.keys(stageNames) as Stage[]).find(
                  (item) => item === event.target.value,
                );
                if (selected) setTarget(selected);
              }}
            >
              {Object.entries(stageNames).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button secondary"
            onClick={async () => {
              const result = await send({
                type: "previewLocalSkill",
                stage: target,
              });
              if (result?.skillPreview) setPreview(result.skillPreview);
            }}
          >
            <FileText size={14} /> Choose SKILL.md
          </button>
          <form
            className="separated"
            onSubmit={submit(async (data) => {
              setOptions(undefined);
              setPath("");
              setPreview(undefined);
              const result = await send({
                type: "browseSkills",
                url: value(data, "url"),
              });
              if (result?.skillOptions) {
                setOptions(result.skillOptions);
                setPath(result.skillOptions.paths[0] ?? "");
              }
            })}
          >
            <label>
              GitHub skill URL
              <input
                name="url"
                type="url"
                required
                maxLength={500}
                placeholder="https://github.com/owner/repository"
              />
            </label>
            <button className="button secondary">
              <Search size={14} /> Find skills
            </button>
          </form>
          {options && (
            <div className="proposal">
              {options.paths.length ? (
                <>
                  <label>
                    Skill file
                    <select
                      value={path}
                      onChange={(event) => setPath(event.target.value)}
                    >
                      {options.paths.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="button secondary"
                    onClick={async () => {
                      const result = await send({
                        type: "previewGithubSkill",
                        source: { ...options.source, path },
                        commit: options.commit,
                        stage: target,
                      });
                      if (result?.skillPreview) setPreview(result.skillPreview);
                    }}
                  >
                    Review skill
                  </button>
                </>
              ) : (
                <p className="small">
                  This repository has no supported SKILL.md files.
                </p>
              )}
            </div>
          )}
        </Panel>
        {preview && (
          <Panel title="Review skill">
            <h3>{preview.name}</h3>
            <p>{preview.description}</p>
            <p className="small">
              <ShieldCheck size={15} /> Instruction text only
            </p>
            <small>{preview.commit ?? preview.digest}</small>
            <pre className="skill-preview">{preview.instructions}</pre>
            <div className="inline-actions">
              <button
                className="button primary"
                onClick={async () => {
                  if (
                    await send({ type: "installSkill", token: preview.token })
                  )
                    setPreview(undefined);
                }}
              >
                <Layers3 size={15} /> Install skill
              </button>
              <button
                className="button secondary"
                onClick={() => setPreview(undefined)}
              >
                Discard
              </button>
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
