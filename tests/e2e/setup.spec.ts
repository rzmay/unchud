import { _electron as electron, expect, test } from "@playwright/test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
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
    const toggle = window.getByRole("button", { name: /appearance/i });
    await toggle.click();
    await expect(toggle).toBeVisible();
    await pageTheme(window);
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
    await window
      .getByRole("button", { name: "Integrations", exact: true })
      .click();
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
    await page.getByLabel("Campaign name").fill("Data roles");
    await page
      .getByLabel("Desired roles")
      .fill("Data Engineer, Analytics Engineer");
    await page
      .getByRole("button", { name: "Save campaign", exact: true })
      .click();
    await expect(page.getByText("Campaign saved.")).toBeVisible();
    await page.getByRole("button", { name: "Save run snapshot" }).click();
    await expect(page.getByText("Run snapshot saved.")).toBeVisible();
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
    await page
      .getByRole("button", { name: "Runtime skills", exact: true })
      .click();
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
    await page
      .getByRole("button", { name: "Runtime skills", exact: true })
      .click();
    const installed = page.locator("article").filter({
      has: page.getByRole("heading", { name: "local-draft-guide" }),
    });
    await expect(installed.getByLabel("Activation")).toHaveValue("enabled");
  } finally {
    await reopened.close();
    await rm(profile, { recursive: true, force: true });
  }
});

async function pageTheme(page: import("@playwright/test").Page) {
  const html = page.locator("html");
  const current = await html.getAttribute("data-theme");
  expect(["light", "dark"]).toContain(current);
  await page.getByRole("button", { name: /appearance/i }).click();
  await expect(html).toHaveAttribute(
    "data-theme",
    current === "light" ? "dark" : "light",
  );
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
    await page.getByLabel("Decorative particles").uncheck();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.locator(".brand-particles")).toHaveCount(0);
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
    await expect(
      page.getByLabel("Also analyze up to eight recent sent Gmail messages"),
    ).not.toBeChecked();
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
