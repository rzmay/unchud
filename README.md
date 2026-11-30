# Unchud

Unchud is a local-first desktop workspace for job searches. Save campaign filters, preview public job listings, organize verified applicant facts and resumes, and track prior applications. Ollama runs inference locally. OpenClaw powers the isolated agent check.

## Install the desktop app

Unchud supports Apple Silicon Macs running macOS 14 or later. Windows and Linux x64 packages are previews with manual Ollama setup. The macOS download is unnotarized. See the distribution guide for installation and for deploying the public website at `unchud.rzmay.com`. [Desktop downloads and website deployment](docs/distribution.md)

Open **Get started** to add a resume, link a professional profile, and describe the work you’re looking for. Unchud names the campaign automatically. Resume and profile steps are optional, and you can return to the guide at any time. The appearance follows your Mac by default. Choose **Light** or **Dark** under **Appearance** to override it.

For features that use local inference, open **Setup** and select **Set up runtime**. Then select a compatible model under **Models**. The smallest recommended preset needs about 8 GiB of unified memory and 4 GB of download space, plus storage headroom. Use **Benchmark** and **OpenClaw check** to verify your setup.

## After the first run

- Open **Campaigns** to save a reusable research brief and criteria. Start with the brief and use **Fine-tune criteria** for optional controls. Unchud names each campaign and run using the local model when available. Search public careers pages or a Greenhouse board, then open **Run history** to review the results.
- Use **Applicant profile** for verified facts, reusable answers, and linked sources. **Resumes** keeps byte-identical originals and exports tailored PDF or editable YAML variants.
- Use **Applications** to record or import past activity. Draft correspondence and save research under **Applicant profile → Notes and drafts**. Manage local AI, permissions, and skills in **Settings**. Open **Ask Unchud** from any page.

![Campaign editor and saved run snapshots](docs/images/campaigns.png)

The app uses local inference and local storage for career data. Public website refreshes, job-board reads, skill updates, and runtime downloads connect to their respective external services. Optional Google connections support reviewing Gmail history and checking Calendar availability. See [Google setup](docs/google.md) and the [implementation status](docs/implementation-status.md) for remaining background scheduling, hosted inference, and submission work.

Use **Applicant profile → Portfolio** to build an editable master career record. In **Applicant profile → Profile sources**, link an account or draft a new profile first. You can learn a reusable writing style from selected sent mail and posts you authored. [Profile, portfolio, and resume guide](docs/profile-and-resumes.md)

[Privacy policy](docs/privacy.md) · [Terms of use](docs/terms.md)

## Develop

Install Node.js 24.22.3 and npm 11.19.0. If you already have this repository open, start at `npm ci`. For a fresh checkout, set `UNCHUD_REPO_URL` to your hosted or local clone source.

```sh
git clone "$UNCHUD_REPO_URL" unchud
cd unchud
npm ci
npm run dev
```

| Command             | Purpose                                                   |
| ------------------- | --------------------------------------------------------- |
| `npm run doctor`    | Inspect hardware, dependency versions, and service health |
| `npm run test`      | Run unit and integration tests                            |
| `npm run test:e2e`  | Run native desktop Playwright tests                       |
| `npm run build`     | Build the production assets                               |
| `npm run package`   | Package the app for the current supported platform        |
| `npm run build:web` | Build the public website                                  |
| `npm run web:dev`   | Start the public website with live reload                 |

See [contributing](CONTRIBUTING.md), [runtime setup](docs/runtime.md), [application pipelines](docs/pipelines.md), and [security](SECURITY.md).
