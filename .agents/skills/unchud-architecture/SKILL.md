---
name: unchud-architecture
description: Change Unchud process boundaries, IPC, persistence, or workspace organization.
---

Read [AGENTS.md](../../../AGENTS.md) and [the runtime architecture](../../../docs/runtime.md). Keep provider adapters independent of Electron. Validate every renderer request in main and preserve one owner per state mutation.
