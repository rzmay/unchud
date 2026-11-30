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
