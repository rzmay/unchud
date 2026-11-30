# Security

Unchud's runtime milestone treats model content and runtime responses as untrusted. The renderer uses sandboxing, context isolation, disabled Node integration, a restrictive content policy, and a narrow IPC bridge. The main process validates the sender and request and requires native confirmation for installation, model download, and model deletion.

The OpenClaw check uses fixed synthetic data and an isolated state directory, home, workspace, and environment. It enables only the local Ollama provider, denies agent tools, disables browser access, and configures no hosted fallback. The check validates the returned fields before showing or persisting them. OpenClaw and Ollama binaries run with the current user's OS permissions. Unchud relies on reviewed binaries, provider configuration, and the absence of tool grants for this milestone. A user-owned service on loopback is trusted to implement Ollama's API.

Node.js and Ollama installers verify publisher release digests before extraction. The Ollama app bundle also passes macOS code-signature verification. The managed OpenClaw install uses npm integrity verification against a bundled lockfile with an independent check of the publisher's root package digest. The app installs to a staging directory before promoting a validated install. It uses no elevation.

The runtime stores no hosted inference credentials or applicant data. Activity logs record operation names and error categories. If you find a vulnerability, share a minimal private reproduction with the maintainers through the repository host's private vulnerability reporting feature when available. Keep credentials, personal information, and sensitive logs out of the report.

## Career data and skill provenance

SQLite stores career records on this device. Resume files are copied into the application data folder with restricted permissions. Career inference goes through the same serialized Ollama adapter as the runtime benchmark and accepts only a selected model with a matching digest and local completion metadata. Job-board reads send a public board token. Skill lookups send repository coordinates, revisions, and paths. Public profile retrieval uses bounded HTTPS requests pinned to resolved public IPv4 addresses and skips redirects, local networks, credentials, and newly discovered origins.

Runtime skill imports accept validated Markdown and bounded GitHub companion Markdown at resolved commits. They provide text to a matching task and receive no process, file, messaging, or network tools. Skill updates retain the previous working revision. Updates that require executable files or unsupported metadata are rejected. Third-party wording can influence generated drafts. Review results before reusing or sharing them.

Career records are accessible to someone with access to the same OS account. Use system disk encryption and account controls where appropriate. Google OAuth refresh tokens and desktop client credentials are encrypted using macOS Keychain-backed Electron storage. Tokens go only to the corresponding Google endpoints. The Google adapters use read-only Gmail metadata and Calendar availability operations.

The Google credentials file can be imported through a native file picker. Credential values stay in the main process and granted tokens remain in the existing macOS-backed vault. Sent writing samples are opt-in and used for the current local inference. Profile publishing is performed in the platform browser. Resume rendering runs the pinned RenderCV executable with an isolated home and a verified offline Typst package. User-uploaded LaTeX is read as a style reference and is never executed by the renderer.
