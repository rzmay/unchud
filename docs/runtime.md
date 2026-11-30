# Local runtime

## Platform and processes

Unchud targets Apple Silicon and macOS 14+. The renderer presents setup and diagnostics. Electron main owns the current runtime operation and checks every request, including approvals for model and software changes. Closing the window leaves the macOS app running. Quitting cancels work and stops the Ollama process started by Unchud. A separate LaunchAgent worker and durable workflow database belong to Milestone 2.

Unchud attaches to a compatible Ollama daemon on the default loopback port. Otherwise it starts a private daemon using a compatible installed binary or a verified user-local copy. The private daemon uses an available loopback port and an app-owned model directory. On APFS, a new private store tries to clone existing standard Ollama model files using copy-on-write. If cloning is unavailable, use the running external Ollama daemon to access its model library or download a selected model through Unchud. Unchud never stops the external daemon. Model removal from a shared daemon requires specific confirmation. Restarting Ollama refreshes an external connection or restarts the daemon Unchud owns.

Hardware checks use macOS memory pressure and available storage. Apple Silicon uses shared memory, so model recommendations reserve headroom and prefer an installed GPT-OSS 20B when it fits. A recommendation is a starting point. Selected tags and digests are persisted across launches and changed only by explicit selection. If a tag's digest changes, reselect it before running inference.

## Runtime and model pins

| Component             | Managed version     | Distribution                                                |
| --------------------- | ------------------- | ----------------------------------------------------------- |
| Desktop               | Electron 45.5.0     | npm and Electron release binaries                           |
| Inference runtime     | Ollama 0.40.18      | Signed publisher macOS ZIP with pinned SHA-256              |
| CLI execution runtime | Node.js 24.22.3     | Publisher arm64 tarball with pinned SHA-256                 |
| Agent runtime         | OpenClaw 2026.11.11 | npm with pinned publisher integrity and dependency lockfile |

Ollama discovery accepts compatible stable 0.x releases from 0.40 onward. The agent adapter currently reuses the tested OpenClaw release. Its Node runtime discovery accepts the patched 24 and 26 lines. [Electron releases](https://releases.electronjs.org/?channel=stable) · [Ollama releases](https://github.com/ollama/ollama/releases/tag/v0.40.18) · [Node archive](https://nodejs.org/dist/v24.22.3/) · [OpenClaw release](https://github.com/openclaw/openclaw/releases/tag/v2026.11.11)

| Tag           | Memory heuristic | Approximate download | Variants                           |
| ------------- | ---------------- | -------------------- | ---------------------------------- |
| `qwen3.5:4b`  | 8 GiB            | 4 GB                 | Q4_K_M or an Apple Silicon variant |
| `qwen3.5:9b`  | 16 GiB           | 7.6 GB               | Q4_K_M or an Apple Silicon variant |
| `gpt-oss:20b` | 24 GiB           | 14 GB                | MXFP4, text input                  |
| `qwen3.5:35b` | 32 GiB           | 22 GB                | Q4_K_M, text and image input       |

The Qwen presets support text and images. All four upstream presets list Apache 2.0 licensing and tool-calling support. The runtime check uses text only. Ollama can resolve different quantizations and artifact sizes for the same tag. The application uses the installed digest and displays actual quantization where available. [Qwen 4B](https://ollama.com/library/qwen3.5:4b) · [Qwen 9B](https://ollama.com/library/qwen3.5:9b) · [GPT-OSS 20B](https://ollama.com/library/gpt-oss:20b) · [Qwen 35B](https://ollama.com/library/qwen3.5:35b)

## Inference and agent execution

The Ollama adapter uses the local API for model metadata, loaded models, streamed pulls, deletion, and structured chat. The application serializes direct and agent inference and defers a run under severe memory pressure. The benchmark runs a synthetic extraction and eligibility fixture twice and records response time, token throughput, schema validity, fixture accuracy, and the loaded model's reported size. First-request time is measured without evicting a shared model. Multi-model comparisons, context stress tests, process peak memory, and tool-call evaluation are later work. [Ollama API](https://docs.ollama.com/api/introduction)

The OpenClaw adapter uses the documented embedded `agent --local --json` command. Each check owns a fresh session, runs with no tools, and sends its synthetic prompt only to the selected local Ollama model. The app validates the isolated config before executing. The future Gateway adapter can implement the same task interface. Live Gateway pairing, tool streaming, and remote connections were deferred for this milestone. [Agent CLI](https://docs.openclaw.ai/cli/agent) · [Ollama provider](https://docs.openclaw.ai/providers/ollama) · [Gateway external apps](https://docs.openclaw.ai/gateway/external-apps)

## Recovery and removal

Use **Diagnostics → Refresh** after starting a shared Ollama daemon. Use **Repair runtime** to retry a partial dependency install. Unchud retains successful dependency installs and only promotes staged components after validation. Use **Cancel** to interrupt an active download or check. A later download can reuse partial data retained by Ollama.

Unchud data lives under `~/Library/Application Support/Unchud/local-runtime` in the packaged app. A development build uses `~/Library/Application Support/unchud/local-runtime`. Removing the app from Applications preserves runtime data. To remove app-owned runtimes and local preferences manually, quit Unchud and move its `local-runtime` folder to the Trash. This also removes models in the private store. Independently installed runtimes and their model library have separate locations.
