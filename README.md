# Unchud

Unchud is a local-first desktop workspace for job searches. Save campaign filters, preview public job listings, organize verified applicant facts and resumes, and track prior applications. Ollama runs inference locally. OpenClaw powers the isolated agent check.

## Install the desktop app

Unchud targets Apple Silicon Macs running macOS 14 or later. Open the Apple Silicon DMG produced by `npm run package`, drag Unchud to Applications, and open it from Finder. Builds shared outside the development machine need Developer ID signing and notarization.

1. Open **Setup**, select **Set up runtime**, and review the installation prompt. Unchud reuses compatible components and installs missing ones in its own data folder. The packaged app requires no development tools.
2. Open **Models** and select a compatible installed model or approve one download. The smallest recommended preset needs about 8 GiB of unified memory and 4 GB of download space, plus storage headroom.
3. Run the **Benchmark** and **OpenClaw check** with synthetic fixtures. Use **Diagnostics** to inspect dependency ownership, availability, and versions.

![Local runtime setup in Unchud](docs/images/setup.png)

## Run your first search

1. Add verified facts and saved answers in **Applicant profile**. Paste resume or profile text under **Profile sources** to queue links. Confirm ownership before retrieving a public page. LinkedIn and Handshake currently use a manual handoff.
2. Import original documents in **Resumes**. Unchud stores byte-identical originals. Use **Generate and export** for tailored PDF and editable YAML variants.
3. Create a campaign under **Campaigns**. Enter explicit filters or preview a local model's suggested changes. Choose **Apply to editor**, then save the default campaign or a separate run snapshot.
4. Enter a public Greenhouse board token and select **Search public jobs**. Open the resulting run snapshot to see ranked listings, exclusions, checks still needed, and source URLs. A search reads listings and records a local result.
5. Use **Applications** to record prior applications or import structured events. Use **Knowledge** to save notes, draft correspondence, or query a supported record through the local helper.
6. Open **Runtime skills** to review an available skill or add a compatible GitHub or local `SKILL.md`. Review the content before installing and enable it for the relevant task.

![Campaign editor and saved run snapshots](docs/images/campaigns.png)

The app uses local inference and local storage for career data. Public website refreshes, job-board reads, skill updates, and runtime downloads connect to their respective external services. Optional Google connections support reviewing Gmail history and checking Calendar availability. See [Google setup](docs/google.md) and the [implementation status](docs/implementation-status.md) for remaining background scheduling, hosted inference, and submission work.

Use **Portfolio** to build an editable master career record. In **Applicant profile → Profile sources**, link an account or draft a new profile first. You can learn a reusable writing style from selected sent mail and posts you authored. [Profile, portfolio, and resume guide](docs/profile-and-resumes.md)

## Develop

Install Node.js 24.22.3 and npm 11.19.0. If you already have this repository open, start at `npm ci`. For a fresh checkout, set `UNCHUD_REPO_URL` to your hosted or local clone source.

```sh
git clone "$UNCHUD_REPO_URL" unchud
cd unchud
npm ci
npm run dev
```

| Command            | Purpose                                                   |
| ------------------ | --------------------------------------------------------- |
| `npm run doctor`   | Inspect hardware, dependency versions, and service health |
| `npm run test`     | Run unit and integration tests                            |
| `npm run test:e2e` | Run native desktop Playwright tests                       |
| `npm run build`    | Build the production assets                               |
| `npm run package`  | Build an Apple Silicon DMG                                |

See [contributing](CONTRIBUTING.md), [runtime setup](docs/runtime.md), [application pipelines](docs/pipelines.md), and [security](SECURITY.md).
