---
status: draft
issue: 59
spec: spec/2026-12-03-59-forwarding-launch.md
coders:
  1: codex # Pure Model logic and independent Node tests.
reviewers:
  - claude # Read-only review of explicit consent and the installed CLI boundary.
  - agy (diff) # Independent review of the applied model and QML.
tiers:
  1: "standard — pure capability, row and argv logic with fixture coverage"
  2: "heavy — the UI must not transfer signing-agent access implicitly"
  3: "light — document and validate the shipped UI"
files:
  - Model.js
  - MicrovmState.qml
  - MicrovmView.qml
  - VmList.qml
  - tests/model/**
  - README.md
  - docs/usage.md
dependencies: []
---

# Plan: Opt into signing-agent forwarding for one VM launch

## Steps

1. Extend `Model.js` where `upstreamFeatures`, `parseVmList`, `disposableRows`, `actionsFor` and `runDetachArgv` already own these contracts. Probe `run --help` on its own. Accept only exact supported flags and known distinct lane names. Keep active lanes on running disposable rows and project one readable label through `ROW_FIELDS`. Preserve identical default argv. Add isolated tests for old and partial capabilities, exact flags before the name, no duplicate or malformed lanes, and an opt-in action only for stopped disposable VMs. Deps: none for preview. Traps: create help cannot tell whether run supports forwarding. Use no inferred authority from list output.
2. In `MicrovmState.qml`, keep the new help probe independent of existing create capability state. Extend only the explicit start action to pass supported choices to the model. In `MicrovmView.qml`, open a human-only forwarding pane initialized unchecked each time and cancel without starting. Check the current stopped disposable row and capability before starting, through the singleton's existing mutation gate. Normal Start, Enter, restart, create, presets and agent replies keep their existing behavior. Show the model label in both row styles in `VmList.qml`. Deps: 1. Traps: no saved choices, no auto-confirm, and no daemon or socket references in QML. Verify cancel and reopening through a fixture and inspect the actual options pane in an isolated test session.
3. Describe per-launch choices and active indicators in the README and usage guide. Run `node tests/run.js`, `nix flake check` and a packaged plugin validation. Before publishing, confirm the exact upstream #2027 commit has merged and read back the two help flags and actual list shape using that package. Keep #59 open for the owner and batch stop features. Deps: 2 and upstream #2027. Traps: the UI must remain usable with the older CLI even after the plugin is released.

## Rollback

Revert this plugin change. The upstream VM lifecycle and current signing
authorization still belong to `nixarchy-vm`.

## Evidence
