---
status: draft
issue: 72
spec: spec/2026-12-30-72-review-findings.md
tiers:
  1: "heavy — decides which signing agents a guest gets, how shares are mounted and which config line is replaced"
  2: "heavy — wires step 1 into the lock, the console and the keyboard; the QML has no automated check"
  3: "standard — new form rules in Model.js with Node tests"
  4: "standard — new row, footer and preset rules in Model.js with Node tests"
  5: "standard — QML wiring of step 4 and the view-state fixes, checked live in step 8"
  6: "standard — two reproductions, each followed by a local fix only if it is real"
  7: "light — documentation in two files, checked by nix flake check"
  8: "standard — live check on the desktop with disposable VMs t1 and t2"
reviewers:
  - codex          # plan review (agent-team: plan reviewer)
  - codex (diff)   # diff review after step 8: Claude implements, so another provider reviews
files:
  - Model.js
  - MicrovmState.qml
  - MicrovmView.qml
  - CreateForm.qml
  - ShortcutSheet.qml
  - VmList.qml          # step 6, only if U3 is real
  - tests/model/*.test.js
  - README.md
  - docs/usage.md
  - plan/2026-12-30-72-review-findings.md
dependencies: []
---

# Plan: the bugs from the December review

All steps stay with the manager: each builds on the one before, so there is no
`coders:` entry. Line numbers are on `main` at d6cf20d.

## Approved decisions (from the intent and spec)

- A start forwards only the signing agents the user picked for it. Each lane is
  named on the command line, on or off, when nixarchy's help lists the
  `--no-<lane>-agent` flags; without those flags they are left out, because
  that nixarchy forwards nothing by default (both arrived in 8c0895f1).
- Read-only shares are written as `readOnly = true;`. Without `--share` in
  nixarchy's help, the form refuses every permanent share. No new minimum
  nixarchy version.
- An edit is refused if the VM's line is no longer `managed` or differs from
  the line the form was opened on. Nothing typed is lost.
- The console of a permanent VM needs a good pending read.
- The help sheet owns the keyboard while open, below only a question.
- Lines the plugin already wrote stay readable and editable.
- Forced stop stays keyboard-only (#69).
- Names not starting with a letter are listed with copy only, and a hint.
- U1 is fixed. U2 and U3 are reproduced first and fixed only if real.
- No new timer, no new minimum version, no new feature.

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 only picked agents are forwarded | Node tests on every run argv; step 8 | pre-merge |
| O2 a read-only share is never mounted writable | Node tests on the emitter, the parser and the form | pre-merge |
| O3 a stale edit is refused with a reason | Node test on `editConflict`; step 8 | pre-merge |
| O4 no console on an unapplied port, no Enter behind the help sheet | Node tests; step 8 | pre-merge |
| O5 the form refuses or warns on B6 to B9 | Node tests | pre-merge |
| O6 B10 to B16 and the small ones are gone | Node tests; step 8 | pre-merge |
| O7 U1 to U3 settled | Node test for U1; step 6 results | pre-merge |
| O8 every Model.js fix had a failing test first | red lines in Evidence | pre-merge |

## Steps

1. `Model.js`: what the user authorised (B1 to B5), tests first.
   - `upstreamFeatures` (:1379): add `noForwarding`, the lanes whose
     `[--no-<lane>-agent]` flag is in the `run` usage line.
   - New `forwardingFlags(selected, noLanes)`: for each lane, `--<lane>-agent`
     when picked, `--no-<lane>-agent` when not picked and in `noLanes`.
     `runDetachArgv(name, noLanes)` and `runForwardingArgv(name, selected,
     supported, noLanes)` (:1614, :1618) both use it. The picker still returns
     null for an unsupported lane or an empty choice.
   - `machineSnippet` (:1297): write `readOnly = true;` or `false;` always.
   - `validateForm` (:1233): with `features` given and `shares !== true`, any
     permanent share is an error: "this nixarchy cannot protect shares; update
     nixarchy".
   - `formFromRow` (:1175) keeps `baseLine: row.line` for a permanent VM. New
     `editConflict(form, rows)` returns the spec's message or "".
     `submitArgvs` (:1781) returns null when it is not empty.
   - `actionsFor` (:1828): the gate reads `pendingUnsure` in place of
     `pendingSync`, and the row hint says "enter: waiting for the pending
     changes to be read".
   - `focusTarget` (:741): `help` when `helpOpen`, after `confirmOpen`.
   → verify by `node tests/run.js`
   Deps: none
   Traps: `parse(emit(f)) == f` must hold; existing edit tests pass rows without
   a matching line and need one; QObject lists are not JS arrays.
2. `MicrovmState.qml`, `MicrovmView.qml`, `ShortcutSheet.qml`: wire step 1.
   - `featureState`: `noForwarding` from `helpFeatures`, not gated on
     `forwardingHelpOk`, so one failed probe cannot drop the off flags.
     `pendingUnsure` is true with `pkgScript` set and `!pending.ok`,
     `pendingStale` or `pendingSync`.
   - `start`, `startForwarding` and `advance` (:458, :470, :535) pass
     `noForwarding`.
   - `submit` (:510): show `Model.editConflict` before the generic refusal.
   - `pendingProcess.onExited` (:936): a parsed `ok: false` keeps the last value
     and sets `pendingStale`.
   - `appsFile.onLoaded` (:1043): on changed text, always bump `appsGen` and,
     with `pkgScript`, set `pendingSync`; then call `readPending`.
     `onActiveChanged` (:310) no longer clears `pendingSync`.
   - View: `focusForMode` passes `helpOpen` and focuses the sheet on `help`;
     `onHelpOpenChanged` calls it later. The sheet handles its own keys (`j`,
     `k`, arrows scroll; any other key emits `dismissed`) and accepts them all.
     The `helpOpen` branches in `keyCatcher` that can no longer run are removed.
   → verify by `nix flake check` and `node tests/run.js`; behaviour in step 8
   Deps: 1
   Traps: a changed `Process.command` while running is dropped; no new poll.
3. `Model.js`: what the form accepts (B6 to B9, FIDO key), tests first.
   - `shareTags` (:1105): class `[A-Za-z0-9_-]`; reserve `work0` to `work3`.
     `parseMachineSnippet` keeps its own list, `ro-store` and `hostdir`.
   - `parseShares` (:1092): refuse `+` in guest paths for both kinds.
   - `parseTemplates` (:318): `profile: true` when the note is exactly
     `Host profile`, with grammar `[A-Za-z][A-Za-z0-9_-]*`; others keep
     `isTemplateName`. `parseVmList` accepts either grammar for a template.
   - `isTemplate` and `templatesMatching` take a `kind` and skip profiles for
     `permanent`. Callers: `validateForm`, `createVmArgv`, `setTemplateArgv`,
     `CreateForm.qml:83`, `:155`.
   - `isVmName` for `permanent` and `isNixAttrName` refuse `if then else assert
     with let in inherit rec`.
   - `validateForm`: `warnings.memory` at exactly 2048.
   - `SSH_KEY` (:1127) accepts `sk-ecdsa-sha2-nistp256@openssh.com`.
   → verify by `node tests/run.js`
   Deps: 1
   Traps: `REFUSED_SHARES` and its fixture are not touched.
4. `Model.js`: rows, footer and presets (B10, B15, B16, U1), tests first.
   - `parsePending`: `machines` is `Object.create(null)`, and so is the default
     in `permanentRows`.
   - New `pendingDue(pending, sync)`: true while anything is queued.
   - `permanentRows`: a row still at runtime `none` with a line becomes
     `stopped` when `pending.ok`, not `neverApplied`, and its change is neither
     `added` nor missing-because-stale. `permanentRows` gets `pendingUnsure`,
     and an unsure read leaves `none`.
   - Listing uses new `isListedName` (`[A-Za-z0-9_-]`, 1 to 255 characters).
     `isReportedName` keeps its first-character rule and allows 255, so long
     names work. `actionsFor` gives only `copy` for a disposable name that does
     not start with a letter; its hint names `nixarchy vm rm -- <name>`.
     `copyArgv` accepts `isListedName`.
   - New `footerLine(state)` holds the order now in `MicrovmView.qml:1296`:
     failed build, then the row's hint, then "finished".
   - `presetNamesArgv` lists names only. `presetsArgv(configHome, names)` reads
     the first 32 names, sorted, by path with `-maxdepth 0`; names must be plain
     file names. Same time and size limits.
   → verify by `node tests/run.js`
   Deps: 3
   Traps: argv arrays only, never `sh -c`; a name starting with `-` is always
   behind its folder path.
5. `MicrovmState.qml`, `MicrovmView.qml`, `CreateForm.qml`: wire step 4 and fix
   the view state.
   - `readPending` (:286) also runs for the bar while `pendingDue`.
   - Presets: names process, then bodies process; exit 124 from either keeps the
     current presets.
   - `abandon` (:641): `queue = []` and `abandoning = true` in both branches.
     It returns early only when nothing runs, `next` is null and the queue is
     empty.
   - Filter (:736): set `filterText`, then take cursor key and index from
     `Model.resolveCursor(rows, "", 0)`.
   - `openForm` (:223): while `!upstreamReady`, keep `{kind, field, preset}` and
     open on `upstreamReady`. `setMode`, `dismiss` and `reset` drop it.
   - `CreateForm.qml:516`: `moveFieldTo(fieldItem.index)`.
   - Refresh button also calls `readPresets`. The key legend is empty outside
     list mode.
   → verify by `nix flake check` and `node tests/run.js`; behaviour in step 8
   Deps: 2, 4
   Traps: `Menu.open` calls `view.reset()` before `openForm`, so the request is
   kept after the reset; a preset picked early must not fill a hidden form.
6. Reproduce U2 and U3 on the build from step 5, on `t1` only.
   - U2: press `r` on `t1`, `SIGSTOP` the `nixarchy-vm stop t1` process this
     started (by pid, matched on its full command line), wait for the 90 s
     limit, then confirm the question within 3 s. Real if it says "Busy" and
     asks again. Fix: hold the offer until `actionProcess` exits.
   - U3: rest the pointer on a row, start `t1` from a terminal so the list
     re-sorts, and see whether the highlight changes VM. Fix: `VmList.qml` hover
     goes through `Ui/PointerMoveGate.qml`.
   - Not reproduced: record it and change nothing.
   → verify by repeating the same reproduction after the fix
   Deps: 5
   Traps: never signal a process that is not `t1`'s; resume or end it after.
7. `README.md`, `docs/usage.md`: forwarding (nothing unless picked, clones
   included, and `f` for those who relied on it), the refused stale edit, the
   refused shares, the 2048 MiB warning, old-style names, "stopped" for an
   applied VM that is not loaded.
   → verify by `nix flake check`
   Deps: 6
   Traps: the key tables stay in the README; `docs-sync`.
8. Live check, AGENTS.md "Verifying live", with new VMs `t1` and `t2` and a copy
   of `apps.nix` and `services.nix` to compare against.
   - Start `t1` with `s`, `enter`, `r` and create-and-start: `pgrep -af` shows
     `--no-ssh-agent --no-gpg-agent` each time, and the list shows no
     forwarding. `f` with SSH only shows `--ssh-agent --no-gpg-agent`.
   - Create `p1` in `apps.nix`, open its edit in both surfaces, save one, then
     the other: the second is refused, and the line is the first one's.
   - Review an edit of `p1`, open help with the mouse, press Enter: the sheet
     closes and `apps.nix` is unchanged.
   - Filter, clear, Esc, then a row key acts on the highlighted row. Click from
     Template into another field, then Enter submits. A cold
     `{"create":true}` opens the form. The refresh button re-reads presets.
   - Remove `p1` with `nixarchy-opt-remove`, remove `t1` and `t2`, restore the
     owner's plugin link, check the bar.
   → verify by each result above, and both files identical to the copies
   Deps: 7
   Traps: never `nixarchy-apply`; never touch a VM other than `t1` and `t2`;
   select rows by filter, not position; restart the shell only while it is
   stopped and swapped; ask the owner before taking the desktop.

## Not proven before the merge

- A real `nixarchy-clone` start. It carries the owner's logins, so it is only
  run if the owner asks. The argv is proven by Node, and nixarchy accepting the
  flags by step 8.
- U1 on a real host, unless the owner names one with a permanent VM.
- B13's race, by reading and code review only.

## Post-merge

1. File the nixarchy-pkg request for an expected-line check in `opt replace`.
2. After the owner's next normal apply, confirm the pending dot clears.

## Tests

- `node tests/run.js`: all pass, more than the 221 of today.
- `nix flake check` and `nix flake check --all-systems --no-build`: pass.

## Rollback

Revert the merge commit. Lines written with `readOnly = true` stay readable by
the previous release, whose parser already accepts them.

## Deviations

None yet.

## Evidence

None yet.

## Review triage

None yet.
