---
status: approved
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
- The console of a permanent VM needs a good pending read; without nixarchy.pkg
  there is none, so no console is offered and the hint says why.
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
     `--no-<lane>-agent` appears anywhere in the help, so an unknown layout
     cannot lose it. The `run` usage line may also hold options with a value:
     `[--clone-max-gib N]` in 8c0895f1 makes today's match fail. The help of
     8c0895f1 and of 66f92e15 are fixtures, and the tests assert the final argv
     for a plain and an SSH-only start on both.
   - New `forwardingFlags(selected, noLanes)`: for each lane, `--<lane>-agent`
     when picked, `--no-<lane>-agent` when not picked and in `noLanes`.
     `runDetachArgv(name, noLanes)` and `runForwardingArgv(name, selected,
     supported, noLanes)` (:1614, :1618) both use it. The picker still returns
     null for an unsupported lane or an empty choice.
   - `machineSnippet` (:1297): write `readOnly = true;` or `false;` always.
   - `validateForm` (:1233): with `features` given and `shares !== true`, any
     permanent share is an error: "this nixarchy cannot protect shares; update
     nixarchy".
   - `parseMachineLines` (:390) also keeps `raw`, the untrimmed line, carried on
     the row. `formFromRow` (:1175) keeps it as `baseLine`. New
     `editConflict(form, rows)` returns the spec's message or "". Tests: changed,
     removed, unsupported and whitespace-only edits.
     `submitArgvs` (:1781) returns null when it is not empty.
   - `actionsFor` (:1828): the gate reads `pendingUnsure` in place of
     `pendingSync`. The row hint is "waiting for the pending changes to be
     read", or, without `pkgScript`, "SSH needs the nixarchy.pkg plugin, which
     knows whether the port is applied".
   - `focusTarget` (:741): `help` when `helpOpen`, after `confirmOpen`.
   → verify by `node tests/run.js`
   Deps: none
   Traps: `parse(emit(f)) == f` must hold; existing edit tests pass rows without
   a matching line and need one; QObject lists are not JS arrays.
2. `MicrovmState.qml`, `MicrovmView.qml`, `ShortcutSheet.qml`: wire step 1.
   - `featureState`: `noForwarding` from `helpFeatures`, not gated on
     `forwardingHelpOk`, so one failed probe cannot drop the off flags.
     `pendingUnsure` comes from a new pure `Model.pendingUnsure({pkgScript,
     pending, stale, sync})`: true unless all four are good. Node cases: before
     the first reply, good then stale, a change during a read, the adapter gone,
     never an adapter, and `writing: true` beside `ok: true` (unsure: an apply
     or a write is running).
   - `pkgFile.onLoadFailed` (:1028) also resets `pending` to its first state.
   - `start` (:426), `startForwarding`, and `advance` (:525, chained starts) pass
     `noForwarding`.
   - `submit` (:472): show `Model.editConflict` before the generic refusal.
   - `pendingProcess.onExited` (:936): a parsed `ok: false` keeps the last value
     and sets `pendingStale`.
   - `appsFile.onLoaded` (:1043): on changed text, always bump `appsGen` and,
     with `pkgScript`, set `pendingSync`; then call `readPending`.
     `onActiveChanged` (:310) no longer clears `pendingSync`.
   - View: `focusForMode` passes `helpOpen` and focuses the sheet on `help`;
     `onHelpOpenChanged` calls it later. The sheet handles its own keys (`j`,
     `k`, arrows scroll; any other key emits `dismissed`) and accepts them all.
     The `helpOpen` branches in `keyCatcher` that can no longer run are removed.
   - `CreateForm` gets `covered`, bound to `helpOpen`; `focusCurrent` does
     nothing while it is set, so an AI reply that lands with the sheet open
     cannot take the keyboard back. Closing the sheet restores the focus.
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
   - `parsePending`: `machines` is `Object.create(null)`. New `emptyPending()`
     builds the first state the same way, for `MicrovmState.qml:190` and for the
     reset in step 2. `permanentRows` looks names up with an own-property check.
   - New `pendingDue(pending, sync)`: true while anything is queued.
   - `permanentRows`: a row still at runtime `none` with a line becomes
     `stopped` when `pending.ok`, not `neverApplied`, and its change is neither
     `added` nor missing-because-stale. `permanentRows` gets `pendingUnsure`,
     and an unsure read leaves `none`.
   - Listing uses new `isListedName` (`[A-Za-z0-9_-]`, 1 to 255 characters).
     `isReportedName` keeps its first-character rule and allows 255, so long
     names work. `actionsFor` gives only `copy` for a disposable name that does
     not start with a letter; its hint names `nixarchy vm rm -- <name>`.
     `copyArgv` accepts `isListedName` and puts `--` before the name: a VM called
     `--help` prints wl-copy's help today.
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
     empty. A new `opSeq` goes up in `run`, `startStream` and `abandon`. The
     queued callback (:1131) keeps the number it was scheduled with and does
     nothing if it changed (pure `Model.continuationDue(scheduled, current,
     queueLength)`, tested for: abandon, then a new operation, then the old
     callback).
   - Filter (:736): set `filterText`, then take cursor key and index from
     `Model.resolveCursor(rows, "", 0)`.
   - `openForm` (:223): while `!upstreamReady`, keep `{kind, field, preset}` and
     open on `upstreamReady`. `setMode`, `dismiss`, `reset`, moving the cursor,
     focusing the filter and any list key, `v` included, drop it.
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
     closes and `apps.nix` is unchanged. Ask the assist, open help before it
     answers, and press Enter after: the sheet closes and nothing is submitted.
   - Filter, clear, Esc, then a row key acts on the highlighted row. Click from
     Template into another field, then Enter submits. A cold
     `{"create":true}` opens the form; with `v` pressed before the checks finish
     it does not. The refresh button re-reads presets.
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
- B13 inside the running shell. Its rule is proven by the Node test on
  `continuationDue`; the wiring by review.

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

- Step 7 was done before step 6: no text in it depends on whether U2 or U3 is
  real, and step 6 needs the owner's desktop.
- Step 6 used `t2` as well as `t1`, so both reproductions could share one wait.
- Step 6 also hides a row's "Open the console" tooltip unless the row is
  highlighted: with U3 fixed, it named a row that Enter would not act on.
- Step 8: the owner's bar has no microvm widget, so the stale edit was tested
  with one surface and nixarchy.pkg's writer instead of two surfaces.
- Step 8 found two leftovers, fixed with it: a red "checking nixarchy…" that
  stayed after the check, and the refusal text shown on the reopened edit. The
  second fix has not been seen live.
- Step 8 was done in two sittings; the second ran the build of c8d9a7c and
  covered the help sheet and the refresh button.
- B16's reason was wrong: nixarchy also accepts `stop -- <name>` for an
  old-style name. The hint and the guide now name it for a running VM. The row
  still offers only `y`.
- `AGENTS.md` changed too, one sentence: its preset rule named the one function
  that read the folder, and there are two now.

## Evidence

- 1 red: `node tests/run.js` → 221 passed, 5 failed (B1 to B5 in tests/model/december.test.js)
- 1: `node tests/run.js` → 226 passed, 0 failed
- 2 red: `git grep -c noForwarding 7770ba6 -- '*.qml'` → no match, so the QML still started VMs without the off flags
- 2: `nix flake check` → all checks passed; `node tests/run.js` → 226 passed; `qmllint` finds no syntax errors in any QML file (behaviour in step 8)
- 3: `node tests/run.js` → 226 passed, 5 failed before the change; 231 passed, 0 failed after. `nix flake check` → all checks passed
- 4: `node tests/run.js` → 231 passed, 5 failed before the change; 236 passed, 0 failed after
- 5: `node tests/run.js` → 236 passed, 1 failed before the change (B13); 237 passed, 0 failed after. `nix flake check` → all checks passed; `qmllint` → no syntax errors (behaviour in step 8)
- 7: `nix flake check` → all checks passed (`docs-sync` included)
- 6: U2 real: `SIGSTOP on 'nixarchy-vm stop t2', answered 0.6 s after the 90 s limit` → "Busy: restarting t2", then the same question again. After the fix: the question opens when the process has ended, and one answer ran `nixarchy-vm stop --force t2`
- 6: U3 real: `t1 started from a terminal, pointer still at 1104,674` → the highlight went from shadow to rfactory-notes-smoke. After the fix it stays on shadow, and moves when the pointer does
- 8: `a log of every nixarchy-vm command line, on t1 and t2` → s, enter, r and create-and-start each ran `run --detach --no-ssh-agent --no-gpg-agent`; f with SSH only ran `--ssh-agent --no-gpg-agent` and the row said "Forwarding: SSH"
- 8: `p1 edit open, line replaced by nixarchy-pkg opt replace, then submit` → "p1 changed since you opened this form: close it and edit again"; the newer line stayed
- 8: `filter t2, clear, esc, t` → acted on the highlighted row, t1; click from Template into Shares, then Enter → submitted; cold {"create":true} opened the form, also after a help probe slowed to 6 s; v pressed during that probe → no form
- 8: `diff of apps.nix, services.nix and shell.json with the copies` → identical; t1, t2 and p1 removed; the owner's plugin link restored; bar healthy
- 8: `node tests/run.js` → 237 passed, 1 failed before the Codex fixes in c8d9a7c; 238 passed, 0 failed after. `nix flake check` → all checks passed
- O1: `node tests/run.js` → B1 cases pass; the commands seen live in step 8 carried the same flags
- O2: `node tests/run.js` → B2 cases pass (emitter, parser and form)
- O3: `node tests/run.js` → B3 cases pass; the stale edit of p1 was refused live in step 8
- O5: `node tests/run.js` → B6 to B9 cases pass
- O6: `node tests/run.js` → B10 to B16 cases pass; live in step 8
- O7: `node tests/run.js` → U1 case passes, not seen on a real host; U2 and U3 were real and are fixed (step 6)
- O8: the red lines above, one for each step that changed Model.js
- 8: `review of p1 open, help opened with the mouse, Enter` → only the sheet closed; the review stayed and apps.nix kept its modification time
- 8: `assist asked, help opened with the mouse, reply arrived under the sheet, Enter` → only the sheet closed; the form was filled in and no VM was created
- 8: `preset file added while the menu was open, then p` → nothing; after a click on refresh, p showed "1 zz-live-check"
- O4: `node tests/run.js` → B4 and B5 cases pass; Enter behind the help sheet checked live as above

## Review triage

- codex r1: 7 findings
- codex r1 F1 [blocker] forwarding flags are missed on 8c0895f1, whose usage line has an option with a value => fixed (step 1; reproduced here)
- codex r1 F2 a queued launch survives abandon and can consume a new operation's queue => fixed (step 5 opSeq)
- codex r1 F3 the pending gate lets a host without nixarchy.pkg through, and U1 can reuse an old reply => fixed (spec B4 amended; steps 1 and 2)
- codex r1 F4 an AI reply takes the keyboard back from the help sheet => fixed (step 2 covered, step 8)
- codex r1 F5 the stale-edit check compares trimmed lines => fixed (step 1 raw; reproduced here)
- codex r1 F6 a remembered create request survives v and the filter; row keys stay inert after filtering on a fresh open => fixed (step 5; the second half is by design: with no active cursor nothing is highlighted, so highlight and keys agree)
- codex r1 F7 the first pending state has a prototype, and a name starting with - reaches wl-copy as an option => fixed (step 4; both reproduced here)
- codex-diff r1: 7 findings
- codex-diff r1 F1 [blocker] the help sheet and preset refresh checks of step 8 have not been run => fixed (run live on the build of c8d9a7c, see Evidence 8)
- codex-diff r1 F2 a failed pending read clears the sync that is still due => fixed (c8d9a7c)
- codex-diff r1 F3 the pending marker of a machine whose name starts with an underscore is dropped => fixed (c8d9a7c; reproduced here)
- codex-diff r1 F4 an applied machine is called stopped before the units have been read => fixed (c8d9a7c)
- codex-diff r1 F5 choosing a row with the pointer does not drop a remembered create request => fixed (c8d9a7c)
- codex-diff r1 F6 a host profile name over 64 characters is refused => fixed (c8d9a7c; reproduced here)
- codex-diff r1 F7 the guide says removal is the only command for an old-style name => fixed (c8d9a7c; confirmed in nixarchy-vm)
