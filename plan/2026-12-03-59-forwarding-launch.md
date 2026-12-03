---
status: approved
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
  - docs/upstream.md
dependencies: []
---

# Plan: Opt into signing-agent forwarding for one VM launch

## Steps

1. Extend `Model.js` where `upstreamFeatures`, `parseVmList`, `disposableRows`, `actionsFor` and `runDetachArgv` already own these contracts. Reuse `nixarchy-vm help` and parse only the anchored `nixarchy vm run` usage line, so old CLIs do not receive a subcommand argument they could treat as a VM name. The provisional syntax is `nixarchy-vm run --detach [--ssh-agent] [--gpg-agent] <name>` and the JSON field is `forwarding: string[]`, lanes ordered `ssh`, then `gpg`. Accept only exact supported flag tokens and known distinct lane names. Add static fixture help and JSON reflecting that draft contract. Add `f` and the `startForwarding` verb to the existing action/shortcut table and separate `runForwardingArgv` from `runDetachArgv`. Keep active lanes only when the JSON running field is true. Project `forwardingText` through `ROW_FIELDS` with an empty permanent-row default. Leave status IPC unchanged. Preserve identical default argv. Add isolated tests for old and partial capabilities, exact flags before the name, no duplicate or malformed lanes, and an opt-in action only for stopped disposable VMs. Deps: none for preview. Traps: flags printed outside the run line do not grant the capability. Use no inferred authority from list output.
2. In `MicrovmState.qml`, gate forwarding on the successful result of the current help Process without affecting the older baseline verdict. Add a separate `startForwarding` method with its own `allowed` check. Keep `start` and the continuation unchanged. In `MicrovmView.qml`, open a human-only forwarding pane initialized unchecked each time and cancel without starting. Show only supported lanes. Space toggles focused lanes; only the explicit Start button confirms. A confirmation with neither lane selected never starts a VM. Clear choices on Esc, mode exit, reset and surface closure. Re-read the row by key on confirmation and check its current stopped state and available capabilities through the singleton mutation gate. Dispatch `f` through the existing row-key path. Normal Start, Enter, restart, create, presets and agent replies keep their existing behavior. Join the new label with shares and secrets in both `VmList.qml` row styles. Deps: 1. Traps: no saved choices, no auto-confirm, and no daemon or socket references in QML. Verify cancel and reopening through a fixture and inspect the actual options pane with a stopped disposable VM in an isolated test session. Mock launch arguments or use synthetic agents only.
3. Document `f`, per-launch choices and active indicators in the README and usage guide. State that restart performs a fresh ordinary launch, and record the help contract in docs/upstream.md. Run `node tests/run.js`, `nix flake check` and a packaged plugin validation. Before publishing, confirm the exact upstream #2027 commit has merged and read back the two help flags and actual list shape using that package. If the landed contract differs, revise the plan and fixture together before publishing. Keep #59 open for the owner and batch stop features. Deps: 2 and upstream #2027. Traps: the UI must remain usable with the older CLI even after the plugin is released.

## Rollback

Revert this plugin change. The upstream VM lifecycle and current signing
authorization still belong to `nixarchy-vm`.

## Evidence

- 1: The checked #2027 draft has both flags in the global `nixarchy-vm help` run usage line. Plugin main already calls the safe global help verb for its baseline support checks.
- 2: `node tests/run.js` → 206 passed, including modal focus priority and clearing forwarding selections on a form transition.
- 2: Offscreen Quickshell loaded the real Omarchy components and confirmed that an empty selection starts nothing, dismissal clears both choices, and selecting SSH starts only `run --detach --ssh-agent fixture` through the recording CLI.
- 2 red: The same offscreen fixture failed on dismissal with the GPG reset deliberately removed.

## Review triage

- claude r1: 8 findings
- claude r1 F1 Missing exact provisional flags and field => fixed (the documented contract and fixture in Step 1)
- claude r1 F2 Extending Start could grant forwarding through Enter => fixed (separate verb, action, start method and argv)
- claude r1 F3 Subcommand help can be unsafe or missing on older versions => fixed (reuse the existing global help operation and limit detection to the literal run usage)
- claude r1 F4 Consent empty, cancellation and transition rules were unspecified => fixed (explicit button and state checks in Step 2)
- claude r1 F5 Restart semantics omitted => fixed (retain plain restart and document it)
- claude r1 F6 Row projection and status IPC needed explicit boundaries => fixed (Steps 1 and 2)
- claude r1 F7 The provisional fixture needed a publish-time revision guard => fixed (Step 3)
- claude r1 F8 Missing upstream docs and safe fixture instructions => fixed (Steps 2 and 3)

- agy-diff r1: 3 findings
- agy-diff r1 F1 Forwarding focus could bypass confirmation => fixed (route through the shared focus decision and refuse submission while a modal is open)
- agy-diff r1 F2 Tab and Enter needed an explicit order and the controls needed theme tokens => fixed (use visible enabled controls for navigation and the Omarchy button's theme properties)
- agy-diff r1 F3 Create and Edit left retained choices => fixed (both routes use the existing mode transition)
