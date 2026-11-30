import { useState, type ReactNode } from "react";
import { Panel } from "./career/forms.js";

const sections = {
  appearance: "Appearance",
  permissions: "Permissions and accounts",
  runtime: "Local AI",
  skills: "Skills",
  data: "Local data",
} as const;
export type SettingsSection = keyof typeof sections;

export function Settings({
  section,
  select,
  returnLabel,
  goBack,
  children,
}: {
  section: SettingsSection;
  select: (section: SettingsSection) => void;
  returnLabel: string;
  goBack: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className="intro">
        <h1>Settings</h1>
        <button className="button secondary" onClick={goBack}>
          Back to {returnLabel}
        </button>
      </div>
      <div
        className="inline-actions tabs"
        role="group"
        aria-label="Settings sections"
      >
        {(Object.keys(sections) as SettingsSection[]).map((id) => (
          <button
            className="button secondary"
            key={id}
            aria-pressed={id === section}
            onClick={() => select(id)}
          >
            {sections[id]}
          </button>
        ))}
      </div>
      {children}
    </>
  );
}

export function LocalData() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function request(type: "exportCareer" | "revealCareerData") {
    setBusy(true);
    try {
      const reply = await window.unchudCareer.invoke({ type });
      setStatus(
        reply.ok
          ? type === "exportCareer"
            ? "Career records exported."
            : ""
          : reply.message,
      );
    } catch {
      setStatus("Could not reach the desktop service.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Local data">
      <p className="small">
        Your resume library, profile, campaigns and history are stored on this
        computer.
      </p>
      <div className="inline-actions">
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void request("exportCareer")}
        >
          Export career records
        </button>
        <button
          className="button secondary"
          disabled={busy}
          onClick={() => void request("revealCareerData")}
        >
          Open local data folder
        </button>
      </div>
      {status && (
        <p className="small" role="status">
          {status}
        </p>
      )}
    </Panel>
  );
}
