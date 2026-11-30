# Website and desktop releases

Unchud is an npm monorepo. The Electron app lives in `apps/desktop` and the public website lives in `apps/web`. The website build copies the shared logo and renders the canonical [privacy policy](privacy.md) and [terms](terms.md) from this directory.

## Deploy the website

1. Import `rzmay/unchud` in Vercel. Keep **Root Directory** at the repository root. The [Vercel configuration](../vercel.json) selects the website workspace and its build output.
2. Use Node.js 24. Vercel installs the web workspace's locked dependencies, runs `npm run build:web`, and serves `apps/web/dist` with clean URLs. There are no required environment variables.
3. In **Settings → Domains**, add `unchud.rzmay.com`. At your DNS provider, set the CNAME for `unchud` to the value Vercel assigns your project. Wait for Vercel to verify the domain and provision HTTPS.
4. For Google OAuth branding, verify `rzmay.com` in Search Console. Use `https://unchud.rzmay.com/`, `https://unchud.rzmay.com/privacy`, and `https://unchud.rzmay.com/terms` for the homepage, privacy policy, and terms.

Run `npm run web:dev` from the repository root to preview the website with live reload. Open the local URL printed by Vite, normally `http://127.0.0.1:5173`. Run `npm run build:web` to generate the production files. [Vercel monorepos](https://vercel.com/docs/monorepos) · [Vercel custom domains](https://vercel.com/docs/domains/set-up-custom-domain)

## Build or publish desktop installers

Run `npm ci` and `npm run package` on the target platform. Native builds write to `release/`.

| Target                   | File                        | Support                                                   |
| ------------------------ | --------------------------- | --------------------------------------------------------- |
| Apple Silicon, macOS 14+ | `Unchud-mac-arm64.dmg`      | Managed setup for Ollama, OpenClaw, and RenderCV          |
| x64 Windows              | `Unchud-windows-x64.exe`    | Preview. Start Ollama separately for local model features |
| x64 Linux                | `Unchud-linux-x64.AppImage` | Preview. Start Ollama separately for local model features |

Windows and Linux previews focus on the career workspace and connecting to compatible Ollama on `127.0.0.1:11434`. Managed runtime setup, OpenClaw checks, and managed PDF export are supported on Apple Silicon macOS. Use **Setup → Refresh Ollama** after starting an external server. The Windows installer is unsigned. On Linux, make the AppImage executable before opening it. Some distributions require FUSE for AppImages.

Push a `v` tag matching the root package version, such as `v0.3.1`. The [release workflow](../.github/workflows/release.yml) builds and smoke-tests all three packages on native runners. It creates a GitHub release draft with the installers and `SHA256SUMS.txt`. Review and publish the draft on GitHub. The website checks the latest published release for the expected asset names and uses direct download URLs for the assets it finds. [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

The macOS bundle uses a local ad-hoc signature and skips Apple notarization. This build requires no Apple Developer account. After trying to open a trusted download, users can choose **System Settings → Privacy & Security → Open Anyway** if their Mac permits it. Keep the app's normal Gatekeeper protections enabled. [Apple support](https://support.apple.com/en-us/102445)

Public builds omit the Google Desktop OAuth file by default. The publisher can supply a separate production Desktop client when packaging. [Google integration setup](google.md)
