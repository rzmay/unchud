# Unchud development

Implement the current milestone end to end and document material deviations. The Electron main process owns desktop IPC and native approvals. The sandboxed preload exposes the typed runtime bridge. React components call that bridge. Platform and provider behavior belongs in `packages/runtime`, which has no Electron dependency. The runtime workspace shipped to OpenClaw lives under `openclaw/workspace`.

Use strict TypeScript, validate IPC and provider data, and keep ownership explicit for every service and filesystem mutation. Preserve persisted selections and user-owned installations. Prefer deterministic code for runtime lifecycle and approval enforcement.

Run `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build`. Use `npm run test:e2e` for desktop changes. Update fixture coverage and documentation when a contract, runtime pin, or setup step changes. See [contributing](CONTRIBUTING.md), [runtime architecture](docs/runtime.md), and [security](SECURITY.md).

Codex discovers repository skills in `.agents/skills`. Other development agents may require explicit installation or instructions. Use equivalent frontend design, Playwright verification, document validation, and security review capabilities when present. For optional third-party skills, first inspect the instructions at a fixed Git revision and follow the agent's native installer. Record the source, revision, and installation command in [contributing](CONTRIBUTING.md). Ship only the OpenClaw workspace in the runtime bundle.

Career features use the SQLite store and typed request handlers under `packages/career`. Reuse the same domain operations in GUI actions and helper commands. Leave verified fields unchanged until the user confirms a change. Document external data destinations and include network-boundary tests when changing inference, skills, credentials, or integration code. Use [application pipelines](docs/pipelines.md) and [the pinned development skill manifest](scripts/development-skills.json).
