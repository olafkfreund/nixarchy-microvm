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
   Use the flag set only by the latest successful nonempty help probe, which currently also guards forwarding. The batch verb must be noninteractive; exercise the recording CLI with the current helper's stdin bytes. Capture the singleton batch epoch on opening the question and require the same epoch when accepted; advance it only when the shared run starts. Put the eligibility rule in the Node-tested model. In either list density, uppercase S asks only after the existing prompt and help handling and while the filter is unfocused. A reset discards the question. Cancel and stale confirmation perform no action. Accepting runs without retry. The host chooses its targets globally at run time, and its first failure line names failed VMs.
   Deps: rehearsal uses the reviewed #2031 contract and a recording CLI. Publication requires that upstream operation and the owner and forwarding views to ship.
   Traps: the user confirms a global batch, regardless of the visible filter. Never construct target names in the UI.

## Rollback

Revert the shortcut package. Ordinary guest operations remain available.

## Review triage

- claude r1: 3 findings
- claude r1 F1 [blocker] The action runner writes a negative answer to stdin => fixed (Step 1 requires a noninteractive host verb)
- claude r1 F2 Capture successful help, never infer a capability from an error => fixed (Step 1 and Node tests)
- claude r1 F3 [blocker] A second surface can accept a stale question => fixed (singleton epoch and repeat case)

The agy diff review found no code blocker. The recorded failure reaches the
plugin as the host's single aggregate stderr line. The exact shipped host
command remains a publication prerequisite.

## Evidence

- 1: `node tests/run.js` → 212 passed.
- 1: `nix flake check -L`, the package build and plugin validation → passed.
- 1: Offscreen Quickshell with two list surfaces → old or failed help, Cancel and a stale confirmation made no call. Accepting once made exactly one call with the batch verb and preserved the host failure summary.
- 1 red: Remove only the singleton epoch check → the same Quickshell fixture failed with “stale other-surface confirmation dispatched again”.
