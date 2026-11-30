import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  BriefcaseBusiness,
  FileText,
  FolderOpen,
  UserRound,
  ArrowDownToLine,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Cpu,
  Gauge,
  HardDrive,
  Layers3,
  Loader2,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Compass,
  Terminal,
  Trash2,
} from "lucide-react";
import type {
  Progress,
  Request,
  RuntimeBridge,
  Snapshot,
} from "../../../packages/runtime/src/contracts.js";
import { GiB, presets } from "../../../packages/runtime/src/models.js";
import "./styles.css";
import { BrandParticles } from "./brand/particles.js";
import { Career, careerTitles, type CareerView } from "./career.js";
import { Panel } from "./career/forms.js";
import { LocalData, Settings, type SettingsSection } from "./settings.js";
import { HelperWidget } from "./helper-widget.js";
import type { HelperDestination } from "../../../packages/career/src/helper.js";
import { gettingStartedFinished } from "./career/onboarding.js";

declare global {
  interface Window {
    unchud: RuntimeBridge;
  }
}

const size = (bytes: number) => `${(bytes / 1_000_000_000).toFixed(1)} GB`;
const timestamp = (date: string) => new Date(date).toLocaleString();
type View = "setup" | "models" | "diagnostics" | "settings" | CareerView;
const appearances = ["system", "light", "dark"] as const;
type Appearance = (typeof appearances)[number];
const systemDark = matchMedia("(prefers-color-scheme: dark)");

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [view, setView] = useState<View>(() =>
    gettingStartedFinished() ? "campaigns" : "welcome",
  );
  const [busy, setBusy] = useState<Request["type"] | null>(null);
  const [progress, setProgress] = useState<Progress>();
  const [notice, setNotice] = useState("");
  const [section, setSection] = useState<SettingsSection>("appearance");
  const [settingsFrom, setSettingsFrom] =
    useState<Exclude<View, "settings">>("welcome");
  const [careerRevision, setCareerRevision] = useState(0);
  function openSettings(target: SettingsSection) {
    if (view !== "settings") setSettingsFrom(view);
    setSection(target);
    setView("settings");
  }
  function navigate(target: CareerView | "setup") {
    if (target === "integrations") openSettings("permissions");
    else if (target === "skills") openSettings("skills");
    else setView(target);
  }
  function navigateHelper(target: HelperDestination) {
    if (target === "settings") openSettings("appearance");
    else if (
      target === "permissions" ||
      target === "runtime" ||
      target === "skills" ||
      target === "data"
    )
      openSettings(target);
    else navigate(target);
  }

  const [effects, setEffects] = useState(
    () => localStorage.getItem("brand-effects") !== "off",
  );
  useEffect(() => {
    localStorage.setItem("brand-effects", effects ? "on" : "off");
  }, [effects]);
  const [appearance, setAppearance] = useState<Appearance>(() => {
    const saved = localStorage.getItem("appearance");
    return appearances.find((option) => option === saved) ?? "system";
  });
  const [dark, setDark] = useState(systemDark.matches);
  const theme =
    appearance === "system" ? (dark ? "dark" : "light") : appearance;
  const running = useRef(false);

  async function invoke(request: Request) {
    if (request.type !== "cancel" && running.current) return;
    if (request.type === "cancel") {
      await window.unchud.invoke(request);
      return;
    }
    running.current = true;
    setBusy(request.type);
    setNotice("");
    setProgress(undefined);
    try {
      const reply = await window.unchud.invoke(request);
      if (reply.ok) {
        if (reply.snapshot) setSnapshot(reply.snapshot);
      } else {
        setNotice(reply.message);
        const refreshed = await window.unchud.invoke({ type: "inspect" });
        if (refreshed.ok && refreshed.snapshot) setSnapshot(refreshed.snapshot);
      }
    } catch {
      setNotice(
        "The desktop runtime could not be reached. Try refreshing diagnostics.",
      );
    } finally {
      setBusy(null);
      setProgress(undefined);
      running.current = false;
    }
  }
  useEffect(() => {
    const unsubscribe = window.unchud.subscribe(setProgress);
    void invoke({ type: "inspect" });
    return unsubscribe;
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    localStorage.setItem("appearance", appearance);
  }, [appearance]);
  useEffect(() => {
    const update = () => setDark(systemDark.matches);
    systemDark.addEventListener("change", update);
    update();
    return () => systemDark.removeEventListener("change", update);
  }, []);

  const ready = snapshot?.dependencies.some(
    (dep) => dep.id === "ollama" && dep.state === "running",
  );
  const runtimesReady =
    ready &&
    snapshot?.dependencies.some(
      (dep) => dep.id === "openclaw" && dep.state === "detected",
    );
  const selected = snapshot?.models.find(
    (model) =>
      model.name === snapshot.selected &&
      model.digest === snapshot.selectedDigest,
  );
  const verified = Boolean(selected && snapshot?.agent);
  const portableRuntime =
    snapshot &&
    (snapshot.hardware.platform !== "darwin" ||
      snapshot.hardware.arch !== "arm64" ||
      Number(snapshot.hardware.version.split(".")[0]) < 14);
  const titles = {
    setup: "Local runtime",
    models: "Models",
    diagnostics: "Diagnostics",
    settings: "Settings",
    ...careerTitles,
  };
  const careerNav = [
    { id: "welcome", name: "Get started", Icon: Compass },
    { id: "campaigns", name: "Campaigns", Icon: BriefcaseBusiness },
    { id: "profile", name: "Applicant profile", Icon: UserRound },
    { id: "applications", name: "Applications", Icon: FolderOpen },
    { id: "resumes", name: "Resumes", Icon: FileText },
  ] as const;
  const careerView = careerNav.find(
    ({ id }) => id === (view === "settings" ? settingsFrom : view),
  )?.id;
  const nav = [
    { id: "setup", name: "Setup", Icon: Layers3 },
    { id: "models", name: "Models", Icon: Box },
    { id: "diagnostics", name: "Diagnostics", Icon: Activity },
  ] as const;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img className="mark" src="./brand/unchud.png" alt="" />
          <span>Unchud</span>
        </div>
        <div className="sidebar-navigation">
          <p className="nav-label">Career</p>
          <nav aria-label="Career navigation">
            {careerNav.map(({ id, name, Icon }) => (
              <button
                key={id}
                className={id === view ? "nav active" : "nav"}
                aria-current={id === view ? "page" : undefined}
                onClick={() => setView(id)}
              >
                <Icon size={17} />
                {name}
                {id === view && (
                  <ChevronRight className="nav-arrow" size={14} />
                )}
              </button>
            ))}
          </nav>
          <p className="nav-label">Runtime</p>
          <nav aria-label="Main navigation">
            {nav.map(({ id, name, Icon }) => (
              <button
                key={id}
                className={id === view ? "nav active" : "nav"}
                aria-current={id === view ? "page" : undefined}
                onClick={() => setView(id)}
              >
                <Icon size={17} />
                {name}
                {id === view && (
                  <ChevronRight className="nav-arrow" size={14} />
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="sidebar-bottom">
          <div className="privacy">
            <ShieldCheck size={16} />
            <span>Local inference</span>
          </div>
          <button
            className={view === "settings" ? "nav active" : "nav"}
            aria-current={view === "settings" ? "page" : undefined}
            onClick={() => openSettings("appearance")}
          >
            <Settings2 size={17} /> Settings
          </button>
        </div>
      </aside>
      <main>
        <header className="top">
          <span>
            Workspace <ChevronRight size={13} /> <strong>{titles[view]}</strong>
          </span>
          {view !== "welcome" && (
            <span className="top-status">
              <i className={ready ? "available" : ""} />
              {busy === "inspect"
                ? "Checking runtime"
                : ready
                  ? "Ollama online"
                  : "Ollama offline"}
            </span>
          )}
        </header>
        <div className="content">
          {careerView && (
            <div hidden={view === "settings"}>
              <Career
                key={careerView}
                view={careerView}
                navigate={navigate}
                openSettings={openSettings}
                revision={careerRevision}
              />
            </div>
          )}
          {view === "settings" ? (
            <Settings
              section={section}
              select={setSection}
              returnLabel={titles[settingsFrom]}
              goBack={() => setView(settingsFrom)}
            >
              {section === "appearance" && (
                <Panel title="Appearance">
                  <label htmlFor="appearance">Theme</label>
                  <select
                    id="appearance"
                    value={appearance}
                    onChange={(event) => {
                      const next = appearances.find(
                        (option) => option === event.target.value,
                      );
                      if (next) setAppearance(next);
                    }}
                  >
                    <option value="system">System</option>
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={effects}
                      onChange={(event) => setEffects(event.target.checked)}
                    />
                    Decorative particles
                  </label>
                </Panel>
              )}
              {section === "permissions" && (
                <>
                  <Panel title="Permissions">
                    <p className="small">
                      Review actions that change your records in the app. Google
                      connections request read-only Gmail or Calendar access
                      through your browser.
                    </p>
                  </Panel>
                  <Career
                    key="connections"
                    view="integrations"
                    embedded
                    navigate={navigate}
                    openSettings={openSettings}
                    revision={careerRevision}
                  />
                </>
              )}
              {section === "runtime" && (
                <>
                  <Panel title="Local AI">
                    <p className="small">
                      Unchud uses Ollama on this device for drafts and research.
                      Choose a model in Models.
                    </p>
                    <div className="inline-actions">
                      <button
                        className="button secondary"
                        onClick={() => setView("setup")}
                      >
                        Set up runtime
                      </button>
                      <button
                        className="button secondary"
                        onClick={() => setView("models")}
                      >
                        Open models
                      </button>
                    </div>
                  </Panel>
                  {snapshot && (
                    <Options
                      key={`${snapshot.context}-${snapshot.keepAlive}`}
                      snapshot={snapshot}
                      busy={!!busy}
                      apply={invoke}
                    />
                  )}
                </>
              )}
              {section === "skills" && (
                <Career
                  key="skills-settings"
                  view="skills"
                  embedded
                  navigate={navigate}
                  openSettings={openSettings}
                  revision={careerRevision}
                />
              )}
              {section === "data" && <LocalData />}
            </Settings>
          ) : (
            !careerView && (
              <>
                <div
                  className={view === "setup" ? "intro setup-intro" : "intro"}
                >
                  {view === "setup" &&
                    effects &&
                    (!busy || busy === "inspect") && (
                      <BrandParticles theme={theme} />
                    )}
                  <p className="eyebrow">
                    <span />{" "}
                    {view === "setup" ? "GETTING STARTED" : "RUNTIME SETTINGS"}
                  </p>
                  <h1>
                    {view === "setup"
                      ? "Set up your local runtime."
                      : view === "models"
                        ? "Manage your models."
                        : "Runtime diagnostics."}
                  </h1>
                  <p>
                    {view === "setup"
                      ? "Connect a local model to draft profiles and tailor resumes."
                      : view === "models"
                        ? "Choose the model Unchud uses for local inference and review its benchmark results."
                        : "Inspect your machine, runtime versions, and service ownership."}
                  </p>
                  <div className="inline-actions">
                    <button
                      className="button secondary"
                      onClick={() =>
                        openSettings(
                          view === "setup" ? "appearance" : "runtime",
                        )
                      }
                    >
                      {view === "setup"
                        ? "Appearance settings"
                        : "Local AI settings"}
                    </button>
                  </div>
                </div>
                {notice && (
                  <div className="callout" role="alert">
                    <CircleAlert size={18} />
                    {notice}
                  </div>
                )}
                {busy && busy !== "inspect" && (
                  <div className="operation" role="status">
                    <Loader2 className="animate-spin" size={18} />
                    <div>
                      <strong>{progress?.phase ?? "Working"}</strong>
                      <p>{progress?.detail ?? "Checking the local runtime…"}</p>
                      {progress?.total && (
                        <>
                          <progress
                            max={progress.total}
                            value={progress.bytes ?? 0}
                          />
                          <small>
                            {size(progress.bytes ?? 0)} / {size(progress.total)}{" "}
                            reported
                          </small>
                        </>
                      )}
                    </div>
                    <button
                      className="button secondary"
                      onClick={() => void invoke({ type: "cancel" })}
                    >
                      Cancel
                    </button>
                  </div>
                )}
                {view === "setup" && (
                  <div className="columns">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Setup checklist</h2>
                          <p>
                            {
                              [
                                runtimesReady,
                                selected,
                                selected &&
                                  snapshot?.benchmark?.valid &&
                                  snapshot.benchmark.extractionCorrect &&
                                  snapshot.benchmark.matchCorrect,
                                verified,
                              ].filter(Boolean).length
                            }{" "}
                            of 4 complete
                          </p>
                        </div>
                        <Layers3 size={20} />
                      </div>
                      <Step
                        Icon={Box}
                        title="Connect local runtimes"
                        detail={
                          portableRuntime
                            ? "Install and start Ollama separately, then refresh to detect it on this computer."
                            : "Detect or install Ollama, Node.js, and OpenClaw."
                        }
                        done={portableRuntime ? !!ready : !!runtimesReady}
                      >
                        <button
                          className="button primary"
                          disabled={!!busy}
                          onClick={() =>
                            void invoke(
                              portableRuntime
                                ? { type: "inspect" }
                                : { type: "provision", approved: true },
                            )
                          }
                        >
                          {portableRuntime
                            ? "Refresh Ollama"
                            : runtimesReady
                              ? "Repair runtime"
                              : "Set up runtime"}
                          <ArrowRight size={15} />
                        </button>
                      </Step>
                      <Step
                        Icon={Cpu}
                        title="Choose a model"
                        detail={
                          selected
                            ? selected.name
                            : snapshot?.recommended
                              ? `Recommended · ${snapshot.recommended}`
                              : "Select a local model that fits your computer."
                        }
                        done={!!selected}
                      >
                        <button
                          className="button secondary"
                          onClick={() => setView("models")}
                        >
                          View models <ChevronRight size={14} />
                        </button>
                      </Step>
                      <Step
                        Icon={Gauge}
                        title="Benchmark inference"
                        detail="Measure latency and validate a job-listing fixture."
                        done={
                          !!(
                            selected &&
                            snapshot?.benchmark?.valid &&
                            snapshot.benchmark.extractionCorrect &&
                            snapshot.benchmark.matchCorrect
                          )
                        }
                      >
                        <button
                          className="button secondary"
                          disabled={!!busy || !selected}
                          onClick={() => void invoke({ type: "benchmark" })}
                        >
                          Run benchmark
                        </button>
                      </Step>
                      <Step
                        Icon={Terminal}
                        title="Verify OpenClaw"
                        detail="Run a local agent check using a synthetic listing."
                        done={verified}
                      >
                        <button
                          className="button secondary"
                          disabled={!!busy || !runtimesReady || !selected}
                          onClick={() => void invoke({ type: "agent" })}
                        >
                          Run agent check
                        </button>
                      </Step>
                    </section>
                    <div className="stack">
                      <HardwarePanel snapshot={snapshot} />
                      <section className="panel inset">
                        <div className="panel-heading compact">
                          <h2>Agent check</h2>
                          <Terminal size={18} />
                        </div>
                        {verified && snapshot?.agent ? (
                          <>
                            <pre>{snapshot.agent.text}</pre>
                            <p className="small">
                              {snapshot.agent.model} ·{" "}
                              {(snapshot.agent.durationMs / 1000).toFixed(1)} s
                              {snapshot.agent.outputTokens !== undefined
                                ? ` · ${snapshot.agent.outputTokens} output tokens`
                                : ""}
                            </p>
                          </>
                        ) : (
                          <p className="small">
                            The first successful run will show the validated
                            fields here.
                          </p>
                        )}
                      </section>
                    </div>
                  </div>
                )}
                {view === "models" && (
                  <div className="columns">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Model library</h2>
                          <p>{snapshot?.models.length ?? 0} installed</p>
                        </div>
                        <Box size={20} />
                      </div>
                      {[
                        ...presets.map((preset) => ({
                          id: preset.id,
                          title: preset.label,
                          detail: `${size(preset.bytes)} estimated · ${preset.memory}+ GB RAM · ${preset.quantization}`,
                          low:
                            !!snapshot &&
                            snapshot.hardware.memory < preset.memory * GiB,
                        })),
                        ...(snapshot?.models
                          .filter((m) => !presets.some((p) => p.id === m.name))
                          .map((m) => ({
                            id: m.name,
                            title: m.name,
                            detail: `${size(m.size)} · ${m.quantization || "Local tag"}`,
                            low: false,
                          })) ?? []),
                      ].map((model) => {
                        const installed = snapshot?.models.some(
                          (m) => m.name === model.id,
                        );
                        return (
                          <div className="model-row" key={model.id}>
                            <div className="step-icon">
                              <Cpu size={17} />
                            </div>
                            <div className="step-copy">
                              <h3>{model.title}</h3>
                              <p>{model.detail}</p>
                              <div className="tags">
                                {model.id === snapshot?.recommended && (
                                  <span>Recommended</span>
                                )}
                                {snapshot?.loaded.includes(model.id) && (
                                  <span>Loaded</span>
                                )}
                                {model.low && (
                                  <span className="warning">
                                    High memory demand
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="model-actions">
                              {installed ? (
                                <>
                                  <button
                                    className="button secondary"
                                    disabled={
                                      !!busy || selected?.name === model.id
                                    }
                                    onClick={() =>
                                      void invoke({
                                        type: "select",
                                        model: model.id,
                                      })
                                    }
                                  >
                                    {selected?.name === model.id ? (
                                      <>
                                        <Check size={14} /> Active
                                      </>
                                    ) : (
                                      "Select"
                                    )}
                                  </button>
                                  <button
                                    className="icon-button"
                                    aria-label={`Remove ${model.title}`}
                                    disabled={!!busy}
                                    onClick={() =>
                                      void invoke({
                                        type: "remove",
                                        model: model.id,
                                        approved: true,
                                      })
                                    }
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </>
                              ) : (
                                <button
                                  className="button secondary"
                                  disabled={!!busy || !ready}
                                  onClick={() =>
                                    void invoke({
                                      type: "pull",
                                      model: model.id,
                                      approved: true,
                                    })
                                  }
                                >
                                  <ArrowDownToLine size={15} /> Download
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </section>
                    <div className="stack">
                      <section className="panel inset">
                        <div className="panel-heading compact">
                          <h2>Benchmark</h2>
                          <Gauge size={18} />
                        </div>
                        {snapshot?.benchmark ? (
                          <>
                            <dl className="metrics">
                              <Metric
                                name="First response"
                                value={`${(snapshot.benchmark.firstMs / 1000).toFixed(2)} s`}
                              />
                              <Metric
                                name="Warm response"
                                value={`${(snapshot.benchmark.warmMs / 1000).toFixed(2)} s`}
                              />
                              <Metric
                                name="Generation"
                                value={`${snapshot.benchmark.tokensPerSecond} tok/s`}
                              />
                              <Metric
                                name="Prompt processing"
                                value={`${snapshot.benchmark.promptPerSecond} tok/s`}
                              />
                              <Metric
                                name="Loaded model size"
                                value={
                                  snapshot.benchmark.loadedBytes === null
                                    ? "Unavailable"
                                    : size(snapshot.benchmark.loadedBytes)
                                }
                              />
                              <Metric
                                name="Fixture validation"
                                value={
                                  snapshot.benchmark.valid &&
                                  snapshot.benchmark.extractionCorrect &&
                                  snapshot.benchmark.matchCorrect
                                    ? "Passed"
                                    : "Review result"
                                }
                              />
                            </dl>
                            <p className="small">
                              {timestamp(snapshot.benchmark.date)} · Ollama{" "}
                              {snapshot.benchmark.runtime}
                            </p>
                          </>
                        ) : (
                          <p className="small">
                            Select an installed model to measure local
                            inference.
                          </p>
                        )}
                        <button
                          className="button secondary"
                          disabled={!!busy || !selected}
                          onClick={() => void invoke({ type: "benchmark" })}
                        >
                          Run benchmark
                        </button>
                      </section>
                      <Panel title="Local AI settings">
                        <button
                          className="button secondary"
                          onClick={() => openSettings("runtime")}
                        >
                          Open Local AI settings
                        </button>
                      </Panel>
                    </div>
                  </div>
                )}
                {view === "diagnostics" && (
                  <div className="columns">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Dependencies</h2>
                          <p>Version and ownership</p>
                        </div>
                        <Settings2 size={20} />
                      </div>
                      {snapshot?.dependencies.map((item) => (
                        <div className="model-row" key={item.id}>
                          <div className="step-icon">
                            <Box size={17} />
                          </div>
                          <div className="step-copy">
                            <h3>{item.name}</h3>
                            <p>
                              {item.detail}
                              {item.version && ` · ${item.version}`}
                              {item.owner !== "none" && ` · ${item.owner}`}
                            </p>
                          </div>
                          <span className="state">{item.state}</span>
                        </div>
                      ))}
                      <div className="actions">
                        <button
                          className="button secondary"
                          disabled={!!busy}
                          onClick={() => void invoke({ type: "inspect" })}
                        >
                          <RefreshCw size={14} /> Refresh
                        </button>
                        <button
                          className="button secondary"
                          disabled={!!busy}
                          onClick={() => void invoke({ type: "restart" })}
                        >
                          Start or restart Ollama
                        </button>
                        <button
                          className="button secondary"
                          disabled={!!busy}
                          onClick={() =>
                            void invoke({ type: "provision", approved: true })
                          }
                        >
                          Repair runtime
                        </button>
                      </div>
                    </section>
                    <HardwarePanel snapshot={snapshot} />
                  </div>
                )}
              </>
            )
          )}
        </div>
      </main>
      <HelperWidget
        navigate={navigateHelper}
        changed={() => setCareerRevision((revision) => revision + 1)}
      />
    </div>
  );
}

function Step({
  Icon,
  title,
  detail,
  done,
  children,
}: {
  Icon: typeof Box;
  title: string;
  detail: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="step">
      <div className={done ? "step-icon done" : "step-icon"}>
        {done ? <CheckCircle2 size={18} /> : <Icon size={18} />}
      </div>
      <div className="step-copy">
        <h3>{title}</h3>
        <p>{detail}</p>
      </div>
      {children}
    </div>
  );
}

function Metric({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function HardwarePanel({ snapshot }: { snapshot?: Snapshot }) {
  const hw = snapshot?.hardware;
  return (
    <section className="panel inset hardware">
      <div className="panel-heading compact">
        <h2>{hw?.platform === "darwin" ? "This Mac" : "This computer"}</h2>
        <Cpu size={19} />
      </div>
      {hw ? (
        <>
          <div className="machine">
            <div className="step-icon">
              <HardDrive size={19} />
            </div>
            <div>
              <h3>{hw.cpu}</h3>
              <p>
                {hw.cores} CPU cores ·{" "}
                {hw.platform === "darwin" ? "macOS" : hw.platform} {hw.version}
              </p>
            </div>
          </div>
          <dl className="metrics">
            <Metric
              name={hw.unified ? "Unified memory" : "System memory"}
              value={`${Math.round(hw.memory / GiB)} GB`}
            />
            <Metric name="Available memory" value={size(hw.available)} />
            <Metric name="Available storage" value={size(hw.storage)} />
            <Metric name="Memory pressure" value={hw.pressure} />
          </dl>
        </>
      ) : (
        <p className="small">
          Hardware details appear after runtime detection.
        </p>
      )}
    </section>
  );
}

function Options({
  snapshot,
  busy,
  apply,
}: {
  snapshot: Snapshot;
  busy: boolean;
  apply: (request: Request) => Promise<void>;
}) {
  const [context, setContext] = useState(snapshot.context);
  const [keepAlive, setKeepAlive] = useState(snapshot.keepAlive);
  return (
    <form
      className="panel inset"
      onSubmit={(event) => {
        event.preventDefault();
        void apply({ type: "options", context, keepAlive });
      }}
    >
      <div className="panel-heading compact">
        <h2>Inference settings</h2>
        <Settings2 size={18} />
      </div>
      <label>
        Context tokens
        <input
          required
          type="number"
          min="4096"
          max="32768"
          value={context}
          onChange={(e) => setContext(e.target.valueAsNumber)}
        />
      </label>
      <label>
        Keep-alive (seconds)
        <input
          required
          type="number"
          min="0"
          max="1800"
          value={keepAlive}
          onChange={(e) => setKeepAlive(e.target.valueAsNumber)}
        />
      </label>
      <button
        className="button secondary"
        disabled={
          busy ||
          (context === snapshot.context && keepAlive === snapshot.keepAlive)
        }
      >
        Save settings
      </button>
    </form>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
