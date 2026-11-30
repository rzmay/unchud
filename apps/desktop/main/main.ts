import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  nativeTheme,
  session,
  shell,
} from "electron";
import { copyFile, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import pino from "pino";
import {
  careerRequest,
  type CareerReply,
  type CareerRequest,
} from "../../../packages/career/src/contracts.js";
import { GoogleIntegration } from "../../../packages/career/src/integrations/google.js";
import { KeychainVault } from "./google-vault.js";
import { CareerService } from "../../../packages/career/src/service.js";
import { constants } from "node:fs";
import { masterMarkdown } from "../../../packages/career/src/portfolio.js";
import { profileUrls } from "../../../packages/career/src/profile-builder.js";
import { RenderCvInstall } from "../../../packages/career/src/rendercv-install.js";
import {
  RenderCv,
  ResumePipeline,
} from "../../../packages/career/src/resume-render.js";
import { readCareerMedia, readOAuthClient } from "./creator-files.js";
import { ResumeLibrary } from "../../../packages/career/src/resumes.js";
import { SkillService } from "../../../packages/career/src/skill-service.js";
import { CareerStore } from "../../../packages/career/src/store.js";
import {
  request,
  type Reply,
  type Request,
} from "../../../packages/runtime/src/contracts.js";
import { RuntimeManager } from "../../../packages/runtime/src/manager.js";

const log = pino();
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

const root = app.getAppPath();
const rendererFile = join(root, "dist/renderer/index.html");
const rendererUrl = pathToFileURL(rendererFile).href;
const publisherGoogle = app.isPackaged
  ? readOAuthClient(
      join(process.resourcesPath, "google-desktop-client.json"),
    ).catch(() => undefined)
  : Promise.resolve(undefined);
let manager: RuntimeManager;
let career: CareerService | undefined;
let window: BrowserWindow | null = null;
let startup: Promise<void>;
let quitting = false;

function openWindow() {
  if (window) {
    window.focus();
    return;
  }
  window = new BrowserWindow({
    width: 1250,
    height: 870,
    minWidth: 830,
    minHeight: 650,
    show: false,
    title: "Unchud",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#151524" : "#f5f4fa",
    ...(process.platform === "darwin" && {
      titleBarStyle: "hiddenInset",
      trafficLightPosition: { x: 20, y: 20 },
    }),
    webPreferences: {
      preload: join(root, "dist/node/apps/desktop/preload/preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.once("ready-to-show", () => window?.show());
  window.once("closed", () => {
    window = null;
  });
  void window.loadFile(rendererFile);
}

async function confirm(value: Request) {
  if (!window) return false;
  const model = "model" in value ? value.model : "";
  const prompt =
    value.type === "provision"
      ? {
          message: "Install or repair local runtimes?",
          detail:
            "Unchud will reuse compatible dependencies and install missing software in its own data folder. This may download several hundred megabytes.",
        }
      : value.type === "pull"
        ? {
            message: `Download ${model}?`,
            detail:
              "Ollama will download model weights. This can use several gigabytes of network data and disk space.",
          }
        : {
            message: `Remove ${model}?`,
            detail:
              "This deletes the model from the connected Ollama server. Other apps using the same server may also lose access to it.",
          };
  const result = await dialog.showMessageBox(window, {
    type: value.type === "remove" ? "warning" : "question",
    ...prompt,
    buttons: ["Cancel", value.type === "remove" ? "Remove Model" : "Continue"],
    defaultId: 0,
    cancelId: 0,
  });
  return result.response === 1;
}

async function approveCareer(value: CareerRequest) {
  const message =
    value.type === "sourceState" && value.status === "connected"
      ? "Confirm that this profile belongs to you?"
      : value.type === "installResumeRenderer"
        ? "Install the local RenderCV renderer and its isolated Python runtime?"
        : value.type === "googleDisconnect"
          ? "Remove this saved Google connection from Unchud?"
          : value.type === "installSkill"
            ? "Install these reviewed local instructions?"
            : value.type === "removeSkill"
              ? "Remove this skill and its saved revisions?"
              : value.type === "deleteRecord" || value.type === "removeResume"
                ? "Delete this local record?"
                : null;
  if (!message) return true;
  if (!window) return false;
  return (
    (
      await dialog.showMessageBox(window, {
        type: "question",
        message,
        ...(value.type === "installSkill" && {
          detail:
            "This grants no tool or network permissions. New custom skills start disabled.",
        }),
        buttons: ["Cancel", "Continue"],
        defaultId: 0,
        cancelId: 0,
      })
    ).response === 1
  );
}

if (gotLock) {
  app.on("second-instance", () => {
    if (app.isReady()) openWindow();
  });
  app.on("activate", () => {
    if (manager && !quitting) openWindow();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("before-quit", (event) => {
    if (!manager || quitting) return;
    event.preventDefault();
    quitting = true;
    void startup
      .then(() => manager.shutdown())
      .finally(() => {
        career?.store.db.close();
        app.quit();
      });
  });

  void app.whenReady().then(async () => {
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    const assets = app.isPackaged ? process.resourcesPath : root;
    const data = join(app.getPath("userData"), "local-runtime");
    const careerData = join(app.getPath("userData"), "career");
    const workspace = join(
      assets,
      app.isPackaged ? "workspace" : "openclaw/workspace",
    );
    manager = new RuntimeManager(
      data,
      workspace,
      join(
        assets,
        app.isPackaged ? "openclaw-install" : "runtime-dist/openclaw",
      ),
    );
    startup = manager.startup().catch(() => {
      log.warn(
        { event: "runtime.startup.failed" },
        "Refresh or repair the runtime from Settings.",
      );
    });
    try {
      const store = new CareerStore(join(careerData, "career.sqlite3"));
      const skills = new SkillService(store);
      skills.initialize(
        await readFile(
          join(workspace, "skills/runtime-check/SKILL.md"),
          "utf8",
        ),
      );
      const library = new ResumeLibrary(store, join(careerData, "resumes"));
      career = new CareerService(
        store,
        skills,
        manager,
        undefined,
        undefined,
        library,
        new GoogleIntegration(
          new KeychainVault(join(careerData, "credentials")),
          (url) => shell.openExternal(url),
        ),
        new ResumePipeline(
          store,
          join(careerData, "variants"),
          manager,
          new RenderCv(
            app.isPackaged
              ? undefined
              : join(app.getAppPath(), ".local/rendercv/bin/rendercv"),
            join(
              assets,
              app.isPackaged
                ? "typst/fontawesome-0.6.0.tar.gz"
                : "runtime-dist/typst/fontawesome-0.6.0.tar.gz",
            ),
            new RenderCvInstall(
              join(careerData, "rendercv-2.8"),
              join(
                assets,
                app.isPackaged
                  ? "typst/rendercv-constraints.txt"
                  : "runtime-dist/typst/rendercv-constraints.txt",
              ),
            ),
          ),
          (id) => library.styleReference(id),
          () => skills.resolve("resume", 32_000)?.instructions.slice(0, 1800),
        ),
      );
      void skills.refreshInstalled();
    } catch {
      log.error(
        { event: "career.startup.failed" },
        "The local career database could not be opened.",
      );
    }
    ipcMain.handle(
      "runtime:request",
      async (event, input: unknown): Promise<Reply> => {
        const frame = event.senderFrame;
        if (
          quitting ||
          !frame ||
          event.sender !== window?.webContents ||
          frame.parent ||
          frame.url !== rendererUrl
        )
          return { ok: false, message: "Unauthorized desktop request." };
        const parsed = request.safeParse(input);
        if (!parsed.success)
          return { ok: false, message: "Invalid runtime request." };
        const value = parsed.data;
        try {
          if (value.type === "cancel") {
            manager.cancel();
            return { ok: true };
          }
          await startup;
          if (value.type === "inspect")
            return { ok: true, snapshot: await manager.inspect() };
          if (
            (value.type === "provision" ||
              value.type === "pull" ||
              value.type === "remove") &&
            !(await confirm(value))
          )
            return { ok: false, message: "Operation cancelled." };
          const snapshot = await manager.act(
            value,
            (progress) => {
              if (!event.sender.isDestroyed())
                event.sender.send("runtime:progress", progress);
            },
            value.type === "agent"
              ? (career?.skills.resolve("runtime-check", 1400) ?? undefined)
              : undefined,
          );
          log.info({ event: "runtime.completed", action: value.type });
          return { ok: true, snapshot };
        } catch (error) {
          log.warn({
            event: "runtime.failed",
            action: value.type,
            kind: error instanceof Error ? error.name : "unknown",
          });
          return {
            ok: false,
            message:
              error instanceof Error && error.name !== "ZodError"
                ? error.message
                : "The runtime returned an unexpected response. Refresh diagnostics and retry.",
          };
        }
      },
    );
    ipcMain.handle(
      "career:request",
      async (event, input: unknown): Promise<CareerReply> => {
        const frame = event.senderFrame;
        if (
          quitting ||
          !frame ||
          event.sender !== window?.webContents ||
          frame.parent ||
          frame.url !== rendererUrl
        )
          return { ok: false, message: "Unauthorized desktop request." };
        if (!career)
          return {
            ok: false,
            message: "The local career database is unavailable.",
          };
        const parsed = careerRequest.safeParse(input);
        if (!parsed.success)
          return {
            ok: false,
            message: "Review the form for missing or invalid values.",
          };
        try {
          const value = parsed.data;
          if (value.type === "googleStatus") {
            const reply = await career.handle(value);
            return reply.ok
              ? { ...reply, publisherGoogle: Boolean(await publisherGoogle) }
              : reply;
          }
          if (value.type === "connectPublisherGoogle") {
            const client = await publisherGoogle;
            if (!client)
              return {
                ok: false,
                message: "This build has no publisher-provided Google client.",
              };
            return await career.handle({
              type: "googleConnect",
              kind: value.kind,
              client,
            });
          }
          if (value.type === "connectGoogleFile") {
            const chosen = await dialog.showOpenDialog(window, {
              properties: ["openFile"],
              defaultPath: app.isPackaged
                ? undefined
                : join(app.getAppPath(), ".local"),
              filters: [{ name: "Desktop OAuth client", extensions: ["json"] }],
            });
            const path = chosen.filePaths[0];
            if (chosen.canceled || !path)
              return { ok: false, message: "File selection cancelled." };
            return career.handle({
              type: "googleConnect",
              kind: value.kind,
              client: await readOAuthClient(path),
            });
          }
          if (value.type === "openProfileSignup") {
            const url = profileUrls[value.platform];
            if (!url)
              return {
                ok: false,
                message: "This provider has no supported signup page.",
              };
            await shell.openExternal(url);
            return { ok: true };
          }
          if (value.type === "attachCareerMedia") {
            const chosen = await dialog.showOpenDialog(window, {
              properties: ["openFile"],
              filters: [
                {
                  name: "Career media",
                  extensions: value.recordId
                    ? ["png", "jpg", "jpeg", "pdf", "txt"]
                    : ["png", "jpg", "jpeg"],
                },
              ],
            });
            const path = chosen.filePaths[0];
            if (chosen.canceled || !path)
              return { ok: false, message: "File selection cancelled." };
            const media = await readCareerMedia(path, value.recordId === null);
            career.store.saveMedia(
              media.name,
              media.kind,
              media.data,
              value.recordId,
            );
            return { ok: true, state: career.state() };
          }
          if (value.type === "viewCareerMedia") {
            const asset = career.store
              .media()
              .find(({ id }) => id === value.id);
            const bytes = asset ? career.store.mediaContent(asset.id) : null;
            if (!bytes || !asset)
              return {
                ok: false,
                message: "This attachment is no longer available.",
              };
            if (asset.kind === "image/png" || asset.kind === "image/jpeg")
              return {
                ok: true,
                mediaPreview: `data:${asset.kind};base64,${Buffer.from(bytes).toString("base64")}`,
              };
            const chosen = await dialog.showSaveDialog(window, {
              title: "Save attachment",
              defaultPath: asset.name,
            });
            if (chosen.canceled || !chosen.filePath)
              return { ok: false, message: "Export cancelled." };
            await writeFile(chosen.filePath, bytes, {
              flag: "wx",
              mode: 0o600,
            });
            return { ok: true };
          }
          if (value.type === "viewVariant" || value.type === "exportVariant") {
            if (!career.variants)
              return {
                ok: false,
                message: "The resume renderer is unavailable.",
              };
            const file = career.variants.file(
              value.id,
              value.type === "viewVariant" ? "pdf" : value.format,
            );
            if (value.type === "viewVariant") {
              if (await shell.openPath(file))
                return {
                  ok: false,
                  message: "The generated PDF could not be opened.",
                };
            } else {
              const chosen = await dialog.showSaveDialog(window, {
                title: "Export resume",
                defaultPath: `resume.${value.format}`,
                filters: [
                  {
                    name: value.format.toUpperCase(),
                    extensions: [value.format],
                  },
                ],
              });
              if (chosen.canceled || !chosen.filePath)
                return { ok: false, message: "Export cancelled." };
              await copyFile(file, chosen.filePath, constants.COPYFILE_EXCL);
            }
            return { ok: true };
          }
          if (value.type === "exportMaster") {
            const chosen = await dialog.showSaveDialog(window, {
              title: "Export master career record",
              defaultPath: "master-career.md",
              filters: [{ name: "Markdown", extensions: ["md"] }],
            });
            if (chosen.canceled || !chosen.filePath)
              return { ok: false, message: "Export cancelled." };
            await writeFile(
              chosen.filePath,
              masterMarkdown(career.store.facts(), career.store.portfolio()),
              { flag: "wx", mode: 0o600 },
            );
            return { ok: true };
          }
          if (value.type === "exportCareer") {
            const selected = await dialog.showSaveDialog(window, {
              title: "Export career records",
              defaultPath: "unchud-career.json",
              filters: [{ name: "JSON", extensions: ["json"] }],
            });
            if (selected.canceled || !selected.filePath)
              return { ok: false, message: "Export cancelled." };
            await writeFile(
              selected.filePath,
              JSON.stringify(
                { exportedAt: new Date().toISOString(), ...career.state() },
                null,
                2,
              ),
              { mode: 0o600, flag: "wx" },
            );
            return { ok: true };
          }
          if (value.type === "revealCareerData") {
            return (await shell.openPath(careerData))
              ? {
                  ok: false,
                  message: "Could not open the local data folder.",
                }
              : { ok: true };
          }
          if (value.type === "openSkillSource") {
            const entry = career.skills
              .read()
              .find(({ id }) => id === value.id);
            if (!entry?.source)
              return { ok: false, message: "No upstream URL is available." };
            const source = entry.source;
            const base = `https://github.com/${source.owner}/${source.repository}`;
            const ref = entry.current?.commit ?? source.ref;
            await shell.openExternal(
              ref ? `${base}/blob/${ref}/${source.path}` : base,
            );
            return { ok: true };
          }
          if (value.type === "openJobSource") {
            const job = career.store
              .runs()
              .flatMap(({ search }) => search?.results ?? [])
              .find(({ id }) => id === value.id);
            if (
              !job ||
              !/^https:\/\/job-boards\.greenhouse\.io\/[\w-]+\/jobs\/\d+$/.test(
                job.source,
              )
            )
              return {
                ok: false,
                message: "The public job link is unavailable.",
              };
            await shell.openExternal(job.source);
            return { ok: true };
          }
          if (value.type === "importResume") {
            const selected = await dialog.showOpenDialog(window, {
              properties: ["openFile"],
              filters: [
                {
                  name: "Resume originals",
                  extensions: ["pdf", "docx", "txt", "md", "tex"],
                },
              ],
            });
            const path = selected.filePaths[0];
            if (selected.canceled || !path)
              return { ok: false, message: "File selection cancelled." };
            await career.resumes?.importOriginal(path);
            return { ok: true, state: career.state() };
          }
          if (value.type === "previewLocalSkill") {
            const selected = await dialog.showOpenDialog(window, {
              properties: ["openFile"],
              filters: [{ name: "Skill instructions", extensions: ["md"] }],
            });
            const path = selected.filePaths[0];
            if (selected.canceled || !path)
              return { ok: false, message: "File selection cancelled." };
            const file = await stat(path);
            if (!file.isFile() || file.size > 24_000)
              return {
                ok: false,
                message: "Choose a SKILL.md file smaller than 24 KB.",
              };
            return {
              ok: true,
              skillPreview: career.skills.previewLocal(
                await readFile(path, "utf8"),
                value.stage,
              ),
            };
          }
          if (!(await approveCareer(value)))
            return { ok: false, message: "Operation cancelled." };
          await startup;
          return await career.handle(value);
        } catch (error) {
          log.warn({
            event: "career.request.failed",
            action: parsed.data.type,
            kind: error instanceof Error ? error.name : "unknown",
          });
          return {
            ok: false,
            message:
              error instanceof Error && error.name !== "ZodError"
                ? error.message
                : "The result did not match the expected format.",
          };
        }
      },
    );
    openWindow();
  });
}
