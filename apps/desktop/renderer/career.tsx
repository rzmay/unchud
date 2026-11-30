import { Portfolio } from "./career/portfolio.js";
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
import { KnowledgeView } from "./career/knowledge.js";
import { Integrations } from "./career/integrations.js";
import { Skills } from "./career/skills.js";
import { Resumes } from "./career/resumes.js";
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
  | "knowledge"
  | "skills"
  | "resumes"
  | "integrations"
  | "portfolio";

export const careerTitles: Record<CareerView, string> = {
  welcome: "Get started",
  campaigns: "Campaigns",
  profile: "Applicant profile",
  applications: "Applications",
  knowledge: "Knowledge",
  skills: "Runtime skills",
  resumes: "Resumes",
  integrations: "Integrations",
  portfolio: "Portfolio",
};
const subtitles: Record<Exclude<CareerView, "welcome">, string> = {
  portfolio:
    "Build a source of truth for your experience, projects, and accomplishments.",
  integrations:
    "Review application messages and find interview availability through optional, read-only Google connections.",
  campaigns:
    "Set your job search criteria. Review local prompt suggestions before saving or creating a run snapshot.",
  profile:
    "Keep verified facts, reusable answers, and professional sources together.",
  applications:
    "Record or import previous applications and review their status history.",
  knowledge:
    "Keep research and corrections on this device. Draft professional correspondence with a local model.",
  skills:
    "Review, install, and enable instructions for specific tasks. Skills receive no tools or network access.",
  resumes:
    "Store copies of your original resumes and add job-specific notes without changing the files.",
};

export function Career({
  view,
  navigate,
}: {
  view: CareerView;
  navigate: (view: CareerView | "setup") => void;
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
  }, []);

  const inferring =
    busy === "interpretCampaign" ||
    busy === "draftCorrespondence" ||
    busy === "askHelper" ||
    busy === "extractProfileText" ||
    busy === "extractProfileSnapshot" ||
    busy === "structurePortfolio" ||
    busy === "draftProfile" ||
    busy === "learnWriting";

  return (
    <>
      {view !== "welcome" && (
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
          {view === "campaigns" && <Campaigns state={state} send={send} />}
          {view === "profile" && <Profile state={state} send={send} />}
          {view === "portfolio" && <Portfolio state={state} send={send} />}
          {view === "applications" && (
            <Applications state={state} send={send} />
          )}
          {view === "knowledge" && <KnowledgeView state={state} send={send} />}
          {view === "skills" && <Skills state={state} send={send} />}
          {view === "resumes" && <Resumes state={state} send={send} />}
        </fieldset>
      )}
    </>
  );
}
