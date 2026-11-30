# Contributing

Use Node.js 24.x and npm 11.19.0, install the lockfile with `npm ci`, then run `npm run dev`. The Electron package fetches its binary on demand. The development shell and end-to-end tests explicitly launch Electron with `ELECTRON_RUN_AS_NODE` unset.

Each repo change should have a clear scope, readable TypeScript, and an observable validation step. Keep provider JSON parsing at the boundary. Use kebab-case filenames and colocate related contracts and implementation. For UI changes, test keyboard navigation, theme switching, and the smallest supported window size. Use Playwright for desktop interaction and screenshots. Use the documents toolchain when resume work begins. Review IPC, environment variables, subprocess arguments, and local state handling when changing runtime behavior.

Commit both lockfiles when changing pins. Re-resolve the managed runtime lock with `npm install --package-lock-only --ignore-scripts --prefix runtime-dist/openclaw`. Check new upstream requirements and published checksums before changing an installer artifact. Record the tested package versions and relevant upstream references in the runtime guide.

## Live validation

`npm run test:live` starts a temporary Ollama process if needed, selects the installed GPT-OSS 20B model, runs the direct benchmark, and invokes the isolated OpenClaw CLI. Supply `UNCHUD_TEST_MODEL` to use another already installed local model. A compatible Node and OpenClaw must be installed for the standard check. Use `npm run test:live -- --provision` to also exercise the normal provisioning path in the temporary profile. Use `--fresh` to download and verify all three pinned components in an isolated directory. These modes can download runtime components. The test performs no model pulls and writes its state outside your normal Unchud profile.

## Development skills

The project skills are versioned in this repository. Open the repository in Codex to discover them. The initial milestone uses the available skill-creator workflow, Playwright, native document tooling when needed, and direct security review. It has no third-party development skill dependency.

## Packaging

Use `npm run package` on Apple Silicon. For a local DMG without a Developer ID identity, use `CSC_IDENTITY_AUTO_DISCOVERY=false npm run package`. For distribution, configure Electron Builder's Developer ID and notarization credentials in a protected build environment, then test the signed, notarized DMG on a clean Apple Silicon Mac. [Electron Builder macOS guide](https://www.electron.build/v26/docs/mac/)

### Pinned development skills

The [development skill manifest](scripts/development-skills.json) contains the upstream repository, exact revision, skill directory, and intended usage. The checked-in Unchud skills remain in `.agents/skills`. Contributors can stage the external skills with the native Codex installer:

```sh
python3 scripts/development-skills.py --dest /tmp/unchud-development-skills
```

Inspect the staged instructions, license, and any tools before enabling the skills. Once reviewed, run the same command with `--dest .agents/skills` to make them discoverable on the next turn. The installer leaves existing entries alone. Update the manifest and stage an empty destination to review a new revision before replacing a current install. For Playwright Interactive, use native TypeScript Playwright tests when `js_repl` is unavailable. Reduce Tokens targets Claude Code. Its context-reduction principles apply here, and its optional proxy and settings changes require a separate review.

Review external connections, logging, local inference routing, and data minimization when changing application paths. Use synthetic resumes, application history, profiles, and skills for verification.
