---
status: approved
issue: 59
spec: spec/2026-12-03-59-operator-batch.md
coders:
  1: "codex — implement the local UI and capability model against a recording CLI"
tiers:
  1: "standard — one existing confirmation and command gate, with explicit acceptance tests"
reviewers:
  - "claude — review compatibility and no dispatch without operator confirmation"
files:
  - Model.js
  - MicrovmState.qml
  - MicrovmView.qml
  - tests/model/commands.test.js
  - tests/model/keys.test.js
  - README.md
  - docs/usage.md
  - docs/upstream.md
  - plan/2026-12-03-59-operator-batch.md
dependencies: []
---

# Plan: Stop the current agent-owned VM batch from the plugin

## Steps

1. Extend `Model.upstreamFeatures` to recognize the exact `nixarchy vm stop-agents` help command and use the current successful help verdict in the shared singleton. Add a dedicated batch command vector with no arguments and a singleton method behind the usual operation guard. Use the shared view’s uppercase S path and existing default-Cancel question to ask once in the normal list mode. Re-read the live capability and busy state from the singleton when accepted. Keep ordinary s and all per-row behavior. The report shows the host command's failures and refreshes both list surfaces. No agent prompt, IPC tool or model field can authorize the action. Document Shift+S in the shortcut sheet, README and guides. Verify Node command/probe/key tests, package and offscreen test with old help, empty or canceled confirmation, accepted confirmation, busy/stale help and repeated key presses. Assert that each accepted confirmation calls exactly `["nixarchy-vm", "stop-agents"]`. Verify the shipped upstream command before publication.
   Deps: rehearsal uses the reviewed #2031 contract and a recording CLI. Publication requires that upstream operation and the owner and forwarding views to ship.
   Traps: the user confirms a global batch, regardless of the visible filter. Never construct target names in the UI.

## Rollback

Revert the shortcut package. Ordinary guest operations remain available.
