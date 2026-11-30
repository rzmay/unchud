import { _electron as electron, expect, test } from "@playwright/test";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

function launchDesktop(profile: string) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (pair): pair is [string, string] =>
        pair[0] !== "ELECTRON_RUN_AS_NODE" && pair[1] !== undefined,
    ),
  );
  const executablePath = process.env.UNCHUD_E2E_EXECUTABLE;
  return electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ["."]), `--user-data-dir=${profile}`],
    env,
  });
}

test("opens the desktop shell and checks navigation, theme, hardware and IPC validation", async () => {
  const profile = await mkdtemp(join(tmpdir(), "unchud-e2e-"));
  const app = await launchDesktop(profile);
  try {
    const window = await app.firstWindow();
    await expect(
      window.getByRole("heading", { name: "Add your resume" }),
    ).toBeVisible();
    await expect(
      window.getByRole("heading", { name: "Add your resume" }),
    ).toHaveCSS("font-family", /New York.*Georgia/);
    await window.getByRole("button", { name: "Setup", exact: true }).click();
    await expect(
      window.getByRole("heading", { name: "Set up your local runtime." }),
    ).toBeVisible();
    await expect(window.getByText("Available storage")).toBeVisible();
    await expect(
      window.getByRole("button", { name: "Run agent check" }),
    ).toBeDisabled();
    await window.screenshot({ path: test.info().outputPath("setup.png") });
    await window.getByRole("button", { name: "Models", exact: true }).click();
    await expect(
      window.getByRole("heading", { name: "GPT-OSS 20B" }),
    ).toBeVisible();
    await window
      .getByRole("button", { name: "Diagnostics", exact: true })
      .click();
    await expect(
      window.getByRole("heading", { name: "OpenClaw" }),
    ).toBeVisible();
    await window.getByRole("button", { name: "Settings", exact: true }).click();
    await pageTheme(window);
    await window
      .getByRole("button", { name: "Diagnostics", exact: true })
      .click();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(830, 650),
    );
    await expect(
      window.getByRole("heading", { name: "Runtime diagnostics." }),
    ).toBeVisible();
    expect(
      await window.evaluate(
        () => document.documentElement.scrollWidth <= globalThis.innerWidth,
      ),
    ).toBe(true);
    await openSetting(window, "Permissions and accounts");
    await expect(
      window.getByRole("heading", { name: "Gmail", exact: true }),
    ).toBeVisible();
    await expect(
      window.getByRole("heading", { name: "Google Calendar", exact: true }),
    ).toBeVisible();
    const rejected = await window.evaluate(() =>
      globalThis.window.unchud.invoke({
        type: "pull",
        model: "vendor/model:cloud",
        approved: true,
      }),
    );
    expect(rejected).toEqual({
      ok: false,
      message: "Invalid runtime request.",
    });
    expect(await window.evaluate(() => "require" in globalThis.window)).toBe(
      false,
    );
    await app.evaluate(({ shell }) => {
      shell.openPath = async (path) => {
        Reflect.set(shell, "fixtureOpenedPath", path);
        return "";
      };
    });
    await openSetting(window, "Local data");
    await window
      .getByRole("button", { name: "Ask Unchud", exact: true })
      .click();
    await expect(
      window.getByRole("dialog", { name: "Ask Unchud" }),
    ).toBeVisible();
    await expect(window.getByLabel("Message", { exact: true })).toBeFocused();
    await window.keyboard.press("Escape");
    await expect(
      window.getByRole("dialog", { name: "Ask Unchud" }),
    ).toHaveCount(0);
    await window
      .getByRole("button", { name: "Open local data folder" })
      .click();
    await expect
      .poll(() =>
        app.evaluate(({ shell }) => Reflect.get(shell, "fixtureOpenedPath")),
      )
      .toBe(await realpath(join(profile, "career")));
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("saves a campaign, queues a source, persists a fact and reviews a local skill", async () => {
  const profile = await mkdtemp(join(tmpdir(), "unchud-career-e2e-"));
  const launch = () => launchDesktop(profile);
  const app = await launch();
  try {
    const page = await app.firstWindow();
    await page.getByRole("button", { name: "Campaigns", exact: true }).click();
    await page
      .getByLabel("Describe the work you’re looking for")
      .fill("Look for teams working on data quality.");
    await expect(page.getByLabel("Campaign name")).toHaveCount(0);
    await expect(page.getByLabel("Desired roles")).toBeHidden();
    await page.getByText("Fine-tune criteria", { exact: true }).click();
    await page
      .getByLabel("Desired roles")
      .fill("Data Engineer, Analytics Engineer");
    await page
      .getByRole("button", { name: "Save campaign", exact: true })
      .click();
    await expect(page.getByText("Campaign saved.")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Data Engineer", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Describe the work you’re looking for"),
    ).toHaveValue("Look for teams working on data quality.");
    await page
      .getByLabel("Describe the work you’re looking for")
      .fill("Look for data quality and observability.");
    await page
      .getByRole("button", { name: "Local AI settings", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Local AI", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Back to Campaigns" }).click();
    await expect(
      page.getByLabel("Describe the work you’re looking for"),
    ).toHaveValue("Look for data quality and observability.");
    await page.getByRole("button", { name: "Record criteria only" }).click();
    await expect(
      page.getByText("Criteria recorded in run history."),
    ).toBeVisible();
    await expect(
      page.locator("summary").filter({ hasText: "Data Engineer · Plan" }),
    ).toBeVisible();
    await page
      .getByRole("heading", { name: "Campaigns", exact: true })
      .scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("campaigns.png") });
    await page
      .getByRole("button", { name: "Applicant profile", exact: true })
      .click();
    await page.getByLabel("Fact label").fill("Main language");
    await page.getByLabel("Details").fill("Python");
    await page.getByRole("button", { name: "Save fact" }).click();
    await expect(
      page.getByRole("heading", { name: "Main language" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Profile sources" }).click();
    await page
      .getByLabel("Resume or profile text")
      .fill(
        "Portfolio at https://example.org/profile; https://github.com/FictionalContributor",
      );
    await page.getByRole("button", { name: "Find links" }).click();
    await expect(
      page.getByText("https://github.com/fictionalcontributor", {
        exact: true,
      }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Applications", exact: true })
      .click();
    await page.getByLabel("Employer", { exact: true }).fill("Cedar Studio");
    await page.getByLabel("Role", { exact: true }).fill("Data Engineer");
    await page.getByLabel("Date", { exact: true }).fill("2026-11-01");
    await page.getByRole("button", { name: "Save event" }).click();
    await expect(page.getByText("1 events added.")).toBeVisible();

    const filename = join(profile, "SKILL.md");
    await writeFile(
      filename,
      "---\nname: local-draft-guide\ndescription: Fictional local instructions\n---\n\nUse a concise greeting.\n",
    );
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
      dialog.showMessageBox = async () => ({
        response: 1,
        checkboxChecked: false,
      });
    }, filename);
    await openSetting(page, "Skills");
    await page.getByRole("button", { name: "Choose SKILL.md" }).click();
    await expect(
      page.getByText("Use a concise greeting.", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Install skill", exact: true })
      .click();
    const installed = page.locator("article").filter({
      has: page.getByRole("heading", { name: "local-draft-guide" }),
    });
    await expect(installed.getByLabel("Activation")).toHaveValue("disabled");
    await installed.getByLabel("Activation").selectOption("enabled");
    await expect(installed.getByLabel("Activation")).toHaveValue("enabled");
  } finally {
    await app.close();
  }
  const reopened = await launch();
  try {
    const page = await reopened.firstWindow();
    await page
      .getByRole("button", { name: "Applicant profile", exact: true })
      .click();
    await expect(page.getByText("Python", { exact: true })).toBeVisible();
    await openSetting(page, "Skills");
    const installed = page.locator("article").filter({
      has: page.getByRole("heading", { name: "local-draft-guide" }),
    });
    await expect(installed.getByLabel("Activation")).toHaveValue("enabled");
  } finally {
    await reopened.close();
    await rm(profile, { recursive: true, force: true });
  }
});

async function openSetting(
  page: import("@playwright/test").Page,
  section: string,
) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: section, exact: true }).click();
}

async function pageTheme(page: import("@playwright/test").Page) {
  const html = page.locator("html");
  const appearance = page.getByLabel("Theme", { exact: true });
  await expect(appearance).toHaveValue("system");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "dark");
  await appearance.selectOption("light");
  await expect(html).toHaveAttribute("data-theme", "light");
  await appearance.selectOption("dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).toHaveAttribute("data-theme", "dark");
  await appearance.selectOption("system");
  await expect(html).toHaveAttribute("data-theme", "light");
}

test("builds a portfolio, opens both profile paths, and honors particle preferences", async () => {
  const profile = await mkdtemp(join(tmpdir(), "unchud-creator-e2e-"));
  const instance = await launchDesktop(profile);
  try {
    const page = await instance.firstWindow();
    await expect(page.locator(".brand img")).toBeVisible();
    await expect
      .poll(async () =>
        page
          .locator(".brand img")
          .evaluate((node: HTMLImageElement) => node.naturalWidth),
      )
      .toBeGreaterThan(0);
    await instance.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1280, 870),
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("button", { name: "Setup", exact: true }).click();
    const canvas = page.locator(".brand-particles");
    await expect(canvas).toHaveAttribute(
      "data-particle-state",
      /^(frozen|unavailable)$/,
      { timeout: 10_000 },
    );
    if ((await canvas.getAttribute("data-particle-state")) === "frozen") {
      const pixels = () =>
        canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
      const frame = await pixels();
      await expect.poll(pixels).toBe(frame);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".brand-particles")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Appearance settings", exact: true })
      .click();
    await page.getByLabel("Decorative particles").uncheck();
    await page.getByRole("button", { name: "Setup", exact: true }).click();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.locator(".brand-particles")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Applicant profile", exact: true })
      .click();
    await page.getByRole("button", { name: "Portfolio", exact: true }).click();
    await page.getByLabel("Name", { exact: true }).fill("Graphics Preview");
    await page
      .getByLabel("Short description")
      .fill("Built a local preview for engineers.");
    await page.getByLabel("Technologies and skills").fill("TypeScript, WebGL");
    await page.getByRole("button", { name: "Save career record" }).click();
    await expect(page.getByText("Career record saved.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Graphics Preview/ }),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("portfolio.png") });
    await page
      .getByRole("button", { name: "Applicant profile", exact: true })
      .click();
    await page.getByRole("button", { name: "Profile sources" }).click();
    await page.getByRole("button", { name: "Create new account" }).click();
    await expect(
      page.getByRole("button", { name: "Draft profile locally" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Writing style", exact: true })
      .click();
    await page.getByText("Add a sent email sample", { exact: true }).click();
    await expect(page.getByLabel("Email you wrote")).toBeVisible();
    await expect(
      page.getByLabel("Also analyze up to eight recent sent Gmail messages"),
    ).not.toBeChecked();
    await page.getByRole("button", { name: "Profile sources" }).click();
    await page.getByRole("button", { name: "Link existing account" }).click();
    await expect(page.getByLabel("Profile URL or identifier")).toBeVisible();
    await page.getByRole("button", { name: "Resumes", exact: true }).click();
    await page.getByRole("button", { name: "Generate and export" }).click();
    await expect(page.getByLabel("Template", { exact: true })).toBeVisible();
    if (process.env.UNCHUD_TEST_RESUMES) {
      test.setTimeout(180_000);
      if (process.env.UNCHUD_E2E_EXECUTABLE) {
        await instance.evaluate(({ dialog }) => {
          dialog.showMessageBox = async () => ({
            response: 1,
            checkboxChecked: false,
          });
        });
        await page.getByText("RenderCV setup", { exact: true }).click();
        await page
          .getByRole("button", { name: "Install or repair RenderCV" })
          .click();
        await expect(page.getByText("RenderCV is ready.")).toBeVisible({
          timeout: 145_000,
        });
      }
      await page.getByLabel("Applicant name").fill("Alex Example");
      await page
        .getByLabel("Use local model to select and order evidence")
        .uncheck();
      await page
        .getByRole("button", { name: "Generate resume", exact: true })
        .click();
      await expect(
        page.getByText("Page count matches the target."),
      ).toBeVisible();
      const filename = join(profile, "exported.pdf");
      await instance.evaluate(({ dialog }, target) => {
        dialog.showSaveDialog = async () => ({
          canceled: false,
          filePath: target,
        });
      }, filename);
      await page
        .getByRole("button", { name: "Export PDF", exact: true })
        .click();
      const { readFile } = await import("node:fs/promises");
      await expect
        .poll(async () =>
          (await readFile(filename).catch(() => Buffer.alloc(0)))
            .subarray(0, 5)
            .toString(),
        )
        .toBe("%PDF-");
    }
    await page.screenshot({
      path: test.info().outputPath("resume-generator.png"),
    });
  } finally {
    await instance.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("guides a first-time user through a resume, profile, and run", async () => {
  const profile = await mkdtemp(join(tmpdir(), "unchud-guide-e2e-"));
  let app = await launchDesktop(profile);
  try {
    let page = await app.firstWindow();
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(830, 650),
    );
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(
      page.getByRole("button", { name: "Settings", exact: true }),
    ).toBeInViewport();
    await expect(
      page.getByRole("heading", { name: "Add your resume" }),
    ).toBeFocused();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.screenshot({ path: test.info().outputPath("guide-dark.png") });
    const resume = join(profile, "fixture-resume.txt");
    await writeFile(resume, "Example applicant\nExperience in analytics.\n");
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [path],
      });
      dialog.showMessageBox = async () => ({
        response: 1,
        checkboxChecked: false,
      });
    }, resume);
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Choose a resume" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByText("fixture-resume.txt")).toBeVisible();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Link a professional profile" }),
    ).toBeFocused();
    await page
      .getByLabel("Profile URL")
      .fill("https://github.com/FictionalContributor");
    await page.getByRole("button", { name: "Link profile" }).click();
    await expect(
      page.getByText("https://github.com/fictionalcontributor"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Set up your first run" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Finish later" }).click();
    await expect(
      page.getByRole("heading", { name: "Campaigns", exact: true }),
    ).toBeVisible();

    await app.close();
    app = await launchDesktop(profile);
    page = await app.firstWindow();
    await expect(
      page.getByRole("heading", { name: "Set up your first run" }),
    ).toBeVisible();
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.getByLabel("Campaign name")).toHaveCount(0);
    const brief =
      "I’m looking for hybrid data analyst roles with public-interest teams.";
    await page.getByLabel("Describe the work you’re looking for").fill(brief);
    await expect(page.getByLabel("Desired roles")).toBeHidden();
    await page
      .getByText("Optional criteria and sources", { exact: true })
      .click();
    await page
      .getByLabel("Desired roles")
      .fill("Data analyst, Business analyst");
    await page.getByLabel("Search a Greenhouse job board now").check();
    await expect(
      page.getByLabel("Board name from the Greenhouse URL"),
    ).toBeVisible();
    await page.getByLabel("Search a Greenhouse job board now").uncheck();
    await page
      .getByText("Optional criteria and sources", { exact: true })
      .click();
    await page.screenshot({ path: test.info().outputPath("guide-light.png") });
    await page.getByRole("button", { name: "Save search brief" }).click();
    await expect(
      page.getByRole("heading", { name: "You’re ready to work" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Open campaigns" }).click();
    await expect(
      page.getByRole("button", { name: /Data analyst/ }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Describe the work you’re looking for"),
    ).toHaveValue(brief);
    await expect(
      page.getByRole("button", { name: "Start search" }),
    ).toBeDisabled();
    await expect(
      page.getByText("Start a search to see its results here."),
    ).toBeVisible();
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test("shows the Google connection supported by the installed build", async () => {
  const profile = await mkdtemp(join(tmpdir(), "unchud-oauth-e2e-"));
  const app = await launchDesktop(profile);
  try {
    const page = await app.firstWindow();
    await openSetting(page, "Permissions and accounts");
    const hasPublisher = process.env.UNCHUD_E2E_PUBLISHER_GOOGLE === "1";
    await expect(
      page.getByRole("button", {
        name: hasPublisher ? "Connect Google" : "Choose OAuth client file",
        exact: true,
      }),
    ).toHaveCount(2);
    expect(
      await page.evaluate(() =>
        globalThis.window.unchudCareer.invoke({ type: "googleStatus" }),
      ),
    ).toEqual({
      ok: true,
      google: { gmail: false, calendar: false },
      publisherGoogle: hasPublisher,
    });
    if (!hasPublisher) {
      expect(
        await page.evaluate(() =>
          globalThis.window.unchudCareer.invoke({
            type: "connectPublisherGoogle",
            kind: "gmail",
          }),
        ),
      ).toEqual({
        ok: false,
        message: "This build has no publisher-provided Google client.",
      });
    }
  } finally {
    await app.close();
    await rm(profile, { recursive: true, force: true });
  }
});
