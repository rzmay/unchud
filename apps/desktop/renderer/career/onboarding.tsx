import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  Link2,
  Search,
  Upload,
} from "lucide-react";
import { defaultFilters } from "../../../../packages/career/src/campaigns.js";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import type { CareerView } from "../career.js";
import {
  ResearchBrief,
  linksInBrief,
  split,
  submit,
  type Send,
} from "./forms.js";

const progressKey = "getting-started";
const steps = [
  {
    id: "resume",
    label: "Resume",
    heading: "Add your resume",
    description: "Keep a copy in Unchud to use when preparing applications.",
    Icon: FileText,
  },
  {
    id: "profile",
    label: "Profile",
    heading: "Link a professional profile",
    description: "Add your LinkedIn, GitHub, Handshake, or portfolio link.",
    Icon: Link2,
  },
  {
    id: "run",
    label: "First run",
    heading: "Set up your first run",
    description: "Tell Unchud what you want in your own words.",
    Icon: Search,
  },
] as const;
type Progress = (typeof steps)[number]["id"] | "done";

export function gettingStartedFinished() {
  return localStorage.getItem(progressKey) === "done";
}

export function Onboarding({
  state,
  send,
  navigate,
}: {
  state: CareerState;
  send: Send;
  navigate: (view: CareerView | "setup") => void;
}) {
  const [step, setStep] = useState<Progress>(() => {
    const saved = localStorage.getItem(progressKey);
    return (
      steps.find(({ id }) => id === saved)?.id ??
      (saved === "done" || state.campaigns.length || state.runs.length
        ? "done"
        : "resume")
    );
  });
  const [profile, setProfile] = useState("");
  const [results, setResults] = useState<number>();
  const [brief, setBrief] = useState("");
  const [roles, setRoles] = useState("");
  const [boardOpen, setBoardOpen] = useState(false);
  const [board, setBoard] = useState("");
  const urls = linksInBrief(brief);
  const searchNow = boardOpen || urls.length > 0;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const index = steps.findIndex(({ id }) => id === step);
  const current = steps[index];
  const connected = state.sources.filter(
    ({ status }) => status === "connected",
  );

  useEffect(() => {
    localStorage.setItem(progressKey, step);
    headingRef.current?.focus();
  }, [step]);

  if (!current)
    return (
      <section className="onboarding">
        <div className="panel onboarding-card">
          <span className="onboarding-icon">
            <Check size={23} />
          </span>
          <h1 ref={headingRef} tabIndex={-1}>
            You’re ready to work
          </h1>
          <p className="onboarding-note">
            {results !== undefined
              ? `Your first search found ${results} ${results === 1 ? "listing" : "listings"}.`
              : state.runs.length
                ? "Your run history is available in Campaigns."
                : state.campaigns.length
                  ? "Your search brief is saved in Campaigns."
                  : "Open Campaigns when you’re ready to set up a search."}
          </p>
          <div className="onboarding-actions">
            <button
              className="button primary"
              onClick={() => navigate("campaigns")}
            >
              Open campaigns <ArrowRight size={16} />
            </button>
          </div>
          <details className="separated">
            <summary>Optional setup</summary>
            <div className="onboarding-actions">
              <button
                className="button secondary"
                onClick={() => navigate("setup")}
              >
                Set up local AI
              </button>
              <button
                className="button secondary"
                onClick={() => navigate("integrations")}
              >
                Connect Google
              </button>
            </div>
          </details>
        </div>
      </section>
    );

  const Icon = current.Icon;
  const next = steps[index + 1]?.id ?? "done";

  return (
    <section className="onboarding" aria-labelledby="onboarding-heading">
      <ol className="onboarding-steps" aria-label="Setup progress">
        {steps.map(({ id, label }, position) => (
          <li key={id} aria-current={step === id ? "step" : undefined}>
            <span className="onboarding-step-number" aria-hidden="true">
              {position < index ? <Check size={14} /> : position + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>
      <div className="panel onboarding-card">
        <span className="onboarding-icon">
          <Icon size={23} />
        </span>
        <h1 id="onboarding-heading" tabIndex={-1} ref={headingRef}>
          {current.heading}
        </h1>
        <p className="onboarding-note">{current.description}</p>

        {step === "resume" && (
          <>
            {state.resumes.length > 0 && (
              <p className="onboarding-saved" role="status">
                <Check size={17} /> <span>{state.resumes[0].name}</span>
              </p>
            )}
            <div className="onboarding-actions">
              {state.resumes.length > 0 && (
                <button
                  className="button primary"
                  onClick={() => setStep(next)}
                >
                  Continue <ArrowRight size={16} />
                </button>
              )}
              <button
                className={
                  state.resumes.length ? "button secondary" : "button primary"
                }
                onClick={() => void send({ type: "importResume" })}
              >
                <Upload size={15} />{" "}
                {state.resumes.length
                  ? "Add another resume"
                  : "Choose a resume"}
              </button>
              {state.resumes.length === 0 && (
                <button
                  className="button secondary"
                  onClick={() => setStep(next)}
                >
                  Skip for now
                </button>
              )}
            </div>
          </>
        )}

        {step === "profile" && (
          <form
            onSubmit={submit(async () => {
              const url = profile.trim();
              if (!(await send({ type: "queueSource", url }))) return;
              if (await send({ type: "sourceState", url, status: "connected" }))
                setProfile("");
            })}
          >
            {connected.map(({ url }) => (
              <p className="onboarding-saved" key={url}>
                <Check size={17} /> <span>{url}</span>
              </p>
            ))}
            <label>
              Profile URL
              <input
                type="url"
                value={profile}
                onChange={(event) => setProfile(event.target.value)}
                maxLength={500}
                placeholder="https://www.linkedin.com/in/your-name"
                required
              />
            </label>
            <p className="small">
              Confirm that the profile is yours to link it.
            </p>
            <div className="onboarding-actions">
              <button
                className={
                  connected.length ? "button secondary" : "button primary"
                }
                disabled={!profile.trim()}
              >
                Link profile
              </button>
              <button
                type="button"
                className={
                  connected.length ? "button primary" : "button secondary"
                }
                onClick={() => setStep(next)}
              >
                {connected.length ? "Continue" : "Skip for now"}
                {connected.length > 0 && <ArrowRight size={16} />}
              </button>
            </div>
          </form>
        )}

        {step === "run" && (
          <form
            onSubmit={submit(async () => {
              if (!brief.trim() && !roles.trim()) return;
              const campaign = {
                filters: { ...defaultFilters, roles: split(roles) },
                researchPrompt: brief,
              };
              const reply = searchNow
                ? await send({
                    type: "startCampaign",
                    campaign,
                    preserve: [],
                    ...(boardOpen ? { board: board.trim() } : { urls }),
                  })
                : await send({ type: "saveCampaign", campaign, preserve: [] });
              if (reply?.campaign) {
                setResults(reply.run?.search?.total);
                setStep("done");
              }
            })}
          >
            <ResearchBrief value={brief} onChange={setBrief} />
            <p className="small">
              If you already know a company or careers page you want to search,
              paste its public link in your brief.
            </p>
            <div className="onboarding-actions">
              <button
                className="button primary"
                disabled={!brief.trim() && !roles.trim()}
              >
                {searchNow ? "Start search" : "Save search brief"}{" "}
                <ArrowRight size={16} />
              </button>
            </div>
            <details className="form-group onboarding-options">
              <summary>Optional criteria and sources</summary>
              <label>
                Desired roles
                <input
                  value={roles}
                  onChange={(event) => setRoles(event.target.value)}
                  placeholder="Data analyst, Business analyst"
                  maxLength={1000}
                />
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={boardOpen}
                  onChange={(event) => setBoardOpen(event.target.checked)}
                />
                Search a Greenhouse job board now
              </label>
              {boardOpen && (
                <>
                  <label>
                    Board name from the Greenhouse URL
                    <input
                      value={board}
                      onChange={(event) => setBoard(event.target.value)}
                      placeholder="company-name"
                      pattern={"[A-Za-z0-9_\\-]{1,80}"}
                      maxLength={80}
                      required
                    />
                  </label>
                  <p className="small">
                    Only the board name is sent to Greenhouse.
                  </p>
                </>
              )}
            </details>
          </form>
        )}
      </div>
      <div className="onboarding-footer">
        {index > 0 && (
          <button
            className="button secondary"
            onClick={() => setStep(steps[index - 1].id)}
          >
            <ArrowLeft size={15} /> Back
          </button>
        )}
        <button
          className="button secondary onboarding-exit"
          onClick={() => navigate("campaigns")}
        >
          Finish later
        </button>
      </div>
    </section>
  );
}
