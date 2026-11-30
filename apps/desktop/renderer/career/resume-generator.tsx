import { useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import type {
  ResumeRequest,
  Variant,
} from "../../../../packages/career/src/resume-render.js";
import { Panel, dateLabel, submit, value, type Send } from "./forms.js";

const themes: Record<ResumeRequest["theme"], string> = {
  engineeringresumes: "Engineering Resumes · technical roles",
  sb2nov: "SB2Nov · software and internships",
  harvard: "Harvard · business and consulting",
  classic: "Classic · general professional",
  moderncv: "ModernCV · experienced professionals",
  academic: "Academic · Classic with research and education emphasis",
};
export function ResumeGenerator({
  state,
  send,
}: {
  state: CareerState;
  send: Send;
}) {
  const [theme, setTheme] = useState<ResumeRequest["theme"]>("classic");
  const [latest, setLatest] = useState<Variant>();
  const [preview, setPreview] = useState<Variant>();
  const [installed, setInstalled] = useState(false);
  const applicant = state.facts.find(
    ({ category, label, verified }) =>
      category === "Contact" &&
      /^((full|legal) )?name$/i.test(label) &&
      verified,
  )?.value;
  return (
    <div className="columns career-columns">
      <Panel title="Generate a resume">
        <details className="form-group">
          <summary>RenderCV setup</summary>
          <p className="small">
            Install RenderCV and its local Python environment. The initial setup
            downloads the renderer and fonts.
          </p>
          <button
            className="button secondary"
            onClick={async () => {
              if (await send({ type: "installResumeRenderer" }))
                setInstalled(true);
            }}
          >
            Install or repair RenderCV
          </button>
          {installed && (
            <p className="small" role="status">
              RenderCV is ready.
            </p>
          )}
        </details>
        <form
          onSubmit={submit(async (data) => {
            const options: ResumeRequest = {
              name: value(data, "name"),
              target: value(data, "target"),
              industry: value(data, "industry"),
              jobText: value(data, "jobText"),
              jobUrl: value(data, "jobUrl"),
              emphasize: value(data, "emphasize"),
              exclude: value(data, "exclude"),
              instructions: value(data, "instructions"),
              pages: Number(value(data, "pages")),
              useInference: data.has("inference"),
              useStyle: data.has("style"),
              styleId: value(data, "styleId") || null,
              theme,
            };
            const result = await send({
              type: "generateResume",
              options,
              preview: false,
            });
            if (result?.variant) setLatest(result.variant);
          })}
        >
          <div className="input-grid">
            <label>
              Applicant name
              <input
                name="name"
                required
                maxLength={120}
                defaultValue={applicant}
              />
            </label>
            <label>
              Target role or objective
              <input name="target" maxLength={200} />
            </label>
            <label>
              Industry
              <input name="industry" maxLength={140} />
            </label>
            <label>
              Target pages
              <input
                type="number"
                name="pages"
                defaultValue={1}
                min={1}
                max={6}
                required
              />
            </label>
          </div>
          <label>
            Template
            <select
              aria-label="Template"
              value={theme}
              onChange={(event) => {
                setTheme(event.target.value as ResumeRequest["theme"]);
                setPreview(undefined);
              }}
            >
              {Object.entries(themes).map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button secondary"
            type="button"
            onClick={async () => {
              const result = await send({
                type: "generateResume",
                preview: true,
                options: {
                  name: "Alex Example",
                  target: "",
                  industry: "",
                  jobText: "",
                  jobUrl: "",
                  emphasize: "",
                  exclude: "",
                  instructions: "",
                  pages: 1,
                  useInference: false,
                  useStyle: false,
                  styleId: null,
                  theme,
                },
              });
              if (result?.variant) {
                setPreview(result.variant);
                await send({ type: "viewVariant", id: result.variant.id });
              }
            }}
          >
            Preview template
          </button>
          {preview && (
            <p className="small" role="status">
              Template preview · {preview.pages} page
            </p>
          )}
          <label className="separated">
            Original resume style reference
            <select name="styleId">
              <option value="">Use the selected template</option>
              {state.resumes.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Job description
            <textarea name="jobText" maxLength={5000} />
          </label>
          <label>
            Job posting URL
            <input type="url" name="jobUrl" maxLength={500} />
          </label>
          <label>
            What to emphasize
            <input name="emphasize" maxLength={600} />
          </label>
          <label>
            What to exclude
            <input
              name="exclude"
              placeholder="Separate phrases with commas"
              maxLength={600}
            />
          </label>
          <label>
            Formatting and content instructions
            <textarea name="instructions" maxLength={1200} />
          </label>
          <label className="check-label">
            <input type="checkbox" name="inference" defaultChecked /> Use local
            model to select and order evidence
          </label>
          <label className="check-label">
            <input type="checkbox" name="style" disabled={!state.writing} /> Use
            my saved writing traits
          </label>
          <p className="small">
            Originals keep their original bytes. Each generation saves a
            separate PDF and editable RenderCV YAML.
          </p>
          <button className="button primary">
            {latest ? "Regenerate resume" : "Generate resume"}
          </button>
        </form>
      </Panel>
      <Panel title="Generated variants">
        {!state.variants.length && (
          <p className="small">Your generated resumes will appear here.</p>
        )}
        {state.variants.map((variant) => (
          <article className="entry" key={variant.id}>
            <h3>{variant.name}</h3>
            <small>
              {variant.pages} pages · {dateLabel(variant.createdAt)}
            </small>
            <p className="small">{variant.note}</p>
            <div className="inline-actions">
              <button
                className="button secondary"
                onClick={() =>
                  void send({ type: "viewVariant", id: variant.id })
                }
              >
                Preview PDF
              </button>
              <button
                className="button secondary"
                onClick={() =>
                  void send({
                    type: "exportVariant",
                    id: variant.id,
                    format: "pdf",
                  })
                }
              >
                Export PDF
              </button>
              <button
                className="button secondary"
                onClick={() =>
                  void send({
                    type: "exportVariant",
                    id: variant.id,
                    format: "yaml",
                  })
                }
              >
                Export YAML
              </button>
            </div>
          </article>
        ))}
      </Panel>
    </div>
  );
}
