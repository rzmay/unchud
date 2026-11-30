import { useEffect, useRef, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";
import type {
  CareerBridge,
  CareerRequest,
  CareerState,
} from "../../../packages/career/src/contracts.js";
import type { Send } from "./career/forms.js";
import { Campaigns } from "./career/campaigns.js";
import { Profile } from "./career/profile.js";
import { Applications } from "./career/applications.js";
import { Integrations } from "./career/integrations.js";
import { Skills } from "./career/skills.js";
import { Resumes } from "./career/resumes.js";
import type { SettingsSection } from "./settings.js";
import { Onboarding } from "./career/onboarding.js";
declare global {
  interface Window {
    unchudCareer: CareerBridge;
  }
}
export type CareerView =
  | "welcome"
  | "campaigns"
  | "profile"
  | "applications"
  | "skills"
  | "resumes"
  | "integrations";

export const careerTitles: Record<CareerView, string> = {
  welcome: "Get started",
  campaigns: "Campaigns",
  profile: "Applicant profile",
  applications: "Applications",
  skills: "Runtime skills",
  resumes: "Resumes",
  integrations: "Integrations",
};
const subtitles: Record<Exclude<CareerView, "welcome">, string> = {
  integrations:
    "Review application messages and find interview availability through optional, read-only Google connections.",
  campaigns:
    "A campaign is your reusable research brief and criteria. A run records one search and its results.",
  profile:
    "Keep the facts, experience, sources, and writing style you reuse across applications.",
  applications:
    "Record or import previous applications and review their status history.",
  skills:
    "Review, install, and enable instructions for specific tasks. Skills receive no tools or network access.",
  resumes:
    "Store copies of your original resumes and add job-specific notes without changing the files.",
};

export function Career({
  view,
  navigate,
  openSettings,
  revision,
  embedded = false,
}: {
  view: CareerView;
  navigate: (view: CareerView | "setup") => void;
  openSettings: (section: SettingsSection) => void;
  revision: number;
  embedded?: boolean;
}) {
  const [state, setState] = useState<CareerState>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<CareerRequest["type"]>();
  const working = useRef(false);
  const send: Send = async (request) => {
    if (working.current) return;
    working.current = true;
    setBusy(request.type);
    setNotice("");
    try {
      const result = await window.unchudCareer.invoke(request);
      if (!result.ok) {
        setNotice(result.message);
        return;
      }
      if (result.state) setState(result.state);
      return result;
    } catch {
      setNotice("The desktop service could not be reached.");
    } finally {
      working.current = false;
      setBusy(undefined);
    }
  };
  useEffect(() => {
    if (view !== "integrations") void send({ type: "list" });
  }, [revision]);

  const inferring =
    busy === "interpretCampaign" ||
    busy === "draftCorrespondence" ||
    busy === "askHelper" ||
    busy === "extractProfileText" ||
    busy === "extractResume" ||
    busy === "extractProfileSnapshot" ||
    busy === "structurePortfolio" ||
    busy === "draftProfile" ||
    busy === "learnWriting";

  return (
    <>
      {view !== "welcome" && !embedded && (
        <div className="intro">
          <h1>{careerTitles[view]}</h1>
          <p>{subtitles[view]}</p>
        </div>
      )}
      {notice && (
        <div className="callout" role="alert">
          <CircleAlert size={18} />
          {notice}
        </div>
      )}
      {busy && (
        <div className="operation" role="status">
          <Loader2 className="animate-spin" size={17} />
          <div>{inferring ? "Running local inference…" : "Working…"}</div>
          {inferring && (
            <button
              className="button secondary"
              onClick={() => void window.unchud.invoke({ type: "cancel" })}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {view === "integrations" && (
        <fieldset disabled={!!busy} className="career-forms">
          <Integrations send={send} />
        </fieldset>
      )}
      {state && (
        <fieldset disabled={!!busy} className="career-forms">
          {view === "welcome" && (
            <Onboarding state={state} send={send} navigate={navigate} />
          )}
          {view === "campaigns" && (
            <Campaigns
              state={state}
              send={send}
              openRuntime={() => openSettings("runtime")}
            />
          )}
          {view === "profile" && (
            <Profile
              state={state}
              send={send}
              openResumes={() => navigate("resumes")}
              openAccounts={() => openSettings("permissions")}
            />
          )}
          {view === "applications" && (
            <>
              <div className="inline-actions">
                <button
                  className="button secondary"
                  onClick={() => openSettings("permissions")}
                >
                  Google connection settings
                </button>
              </div>
              <Applications state={state} send={send} />
            </>
          )}
          {view === "skills" && <Skills state={state} send={send} />}
          {view === "resumes" && (
            <>
              <div className="inline-actions">
                <button
                  className="button secondary"
                  onClick={() => openSettings("runtime")}
                >
                  Local AI settings
                </button>
              </div>
              <Resumes state={state} send={send} />
            </>
          )}
        </fieldset>
      )}
    </>
  );
}
