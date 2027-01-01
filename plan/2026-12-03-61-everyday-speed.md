---
status: approved
issue: 61
spec: spec/2026-12-03-61-everyday-speed.md
coders:
  1: codex   # small tricky pure logic in Model.js: names, labels, argv, transitions, the window match, with tests
  2: coder   # view wiring: the suggested name, the template follow, select-on-focus, p then a digit
  5: coder   # notification Process component, its cap and the three event sources, from step 1's helpers
  6: coder   # Panel labelText and two manifest settings
  7: coder   # README, docs/usage.md, AGENTS.md
reviewers:
  - codex    # plan reviewer (agent-team): this draft against the spec and the code
  - agy      # diff reviewer: a provider other than the implementers (Codex and Claude)
tiers:
  1: standard  # local new logic with tests
  2: standard  # routine view wiring with a Model test for the follow rule
  3: heavy     # concurrency: a chain on the one mutation lock and the stream exit
  4: standard  # one read-only Process and an exact-match lookup, with tests
  5: standard  # new Process lifecycle with a cap; text is fixed phrases and names only
  6: light     # two files, about 30 lines, existing settings tests
  7: light     # docs only
---

# Plan: faster everyday use

**Branch:** `feat/61-everyday-speed`, rebased onto `origin/main` `226ef17`,
which has #59. Line numbers were read there.

## Decisions carried from the intent and the spec

1. **`c`, then Enter, gives a running disposable VM.**
   - The name is pre-filled with `Model.suggestName(template, rows)`, which
     is `<template>-N` with the smallest free `N ≥ 1`, or `""` if the result
     would fail `isVmName(…, "disposable")`.
   - It is used only for a new disposable create: not for an edit, `i`, or a
     permanent VM.
   - It follows a template change while the name still equals the
     suggestion.
   - The Name text is selected when focused with a suggestion.
   - Start-now is on by default, and `startAfterCreate` (`Model.js:1312`)
     already chains the run.
2. **`p`, then a digit, creates from a preset at any time.**
   - It arms a one-key pick with a hint from `presetLine` (`Model.js:2254`).
   - A digit goes through `presetIndex` (`Model.js:2250`) and `pickPreset`.
   - Any other key disarms it.
   - `p` is hidden when there are no presets.
   - The empty-state digits are unchanged.
3. **Enter on a stopped disposable VM starts it, then opens its console** once
   `run --detach` exits 0.
   - `consoleAfter` is cleared by any other exit or a newer mutation.
   - A permanent VM keeps today's Enter.
4. **Notifications go out only when no surface is open** (`!active`):
   - a start finished (with an "Open console" action);
   - a start failed;
   - a delete gave up;
   - a permanent unit failed.

   Details:
   - Unit failures come from `newlyFailed(prev, now)` across two successive
     reads; the first read is silent.
   - No new timer: the reads happen on the bar's existing poll or while a
     surface is open.
   - Text holds a name and a fixed phrase only.
   - Actions use `--wait` in a Process created per notification, at most 4
     waiting at once.
   - Setting `notify`, default true.
5. **The bar label:** the running count, `•` for a pending apply, `…` during a
   build. Setting `showCount`, default true, hides only the count.
6. **One console per VM:**
   - The app id is `org.omarchy.microvm-console-<name>`, for both the
     disposable console and the permanent SSH console.
   - Before launching, `hyprctl clients -j` is matched by exact class, and the
     window is focused with
     `hyprctl dispatch 'hl.dsp.focus({ window = "address:<addr>" })'`. The
     address is checked against `^0x[0-9a-f]{1,16}$`.
   - A failed or slow lookup (2 s) launches as today.
   - Not `omarchy-launch-or-focus-tui`: its `\b` regex matches `t1` against
     `t1-x`.

## Revisions after Codex's plan review (2026-12-03)

Codex reviewed the draft through agent-mcp (gpt-6.2-astra). Each finding was
checked against the cited lines. These revisions override the step text
where they differ.

1. **P1, console identity includes the kind.**
   - The app id is `org.omarchy.microvm-console-<kind>-<name>`, because a
     disposable and a permanent VM may share a name
     (`validateForm`, `Model.js:1103-1106`).
   - **Deviation from spec §6:** the spec named the app id without the kind;
     this plan adds it.
   - Step 1 tests two same-named rows of different kinds.
2. **P1, the console opens for the completed start, not the stopped row.**
   - Step 4 splits `console_` into two parts:
     - a row-checked entry, for Enter on a running row;
     - `launchConsole(target)`, where `target = {kind, name, launchArgv}` is
       built and validated in `Model.consoleTarget(row, …)`.
   - Step 3 binds `consoleAfter` to the accepted stream as a target, not by
     parsing `streamTitle`.
   - It is cleared on an accepted replacement mutation, on its own exit, and
     by `startStream` starts that bypass `run()`.
   - Step 4 lands before step 3; they swap.
   - `MicrovmView.qml:280` is updated with the rename.
3. **P1, the live-test cleanup removes only what the test created.**
   - Snapshot the VM names first, and remove only names that are new
     afterwards, each after its stop.
   - The notification test stops `t1` between the CLI start and the popup
     start.
4. **P2, `p` is a one-shot guard on every key route.**
   - `presetArmed` is consumed by `handleTextKey` and by the `PanelKeyCatcher`
     handlers (`MicrovmView.qml:497-511`: activate, delete, move, close,
     tab), so `p` then Enter only disarms.
   - It is reset in `dismiss` and on reopen.
   - `p` is offered through `listActions` only when presets exist and create
     is available.
   - `commands.test.js:177-182` and a `p` wiring test are updated.
5. **P2, the Name field shows what will be submitted.**
   - The suggestion is set in `CreateForm.start` before `setForm`.
   - A template follow writes the Name input and bumps `formVersion`
     (`CreateForm.qml:357-362`, `485-490`).
   - Ownership of the suggestion ends on an edit, an agent fill, a preset, a
     switch to permanent, or the user typing.
6. **P2, guarding a launch in flight.**
   - A per-target "launching" mark holds for up to 3 s, cleared when a lookup
     finds the window.
   - A second request in that window is ignored.
   - No lock and no idle poll.
   - Each request captures its own target before the lookup starts.
7. **P2, focus failure falls back to a launch.**
   - Focus runs in a small Process. A non-zero exit, or a stdout that isn't
     `ok`, launches instead, as `omarchy-launch-or-focus:15` does.
   - `Model.clientsArgv()` (`["timeout", "2", "hyprctl", "clients", "-j"]`)
     is built and tested in `Model.js`.
8. **P2, the fifth start notification goes out without an action.**
   - `notifyArgv(event, withAction)` builds the started notification with or
     without `--wait -A`.
   - A slot is released on every exit path.
   - Each action is bound to its own target.
   - The README lists `notify-send` and `hyprctl` as requirements.
9. **P2, timeouts.**
   - One decision, `Model.timeoutNotice(next)`, is reached from both the
     deadline timer and `continueAfter`'s timeout path before the step is
     cleared.
   - It notifies only when `next.then === "rm"`; a restart timeout doesn't
     notify.
   - Exactly one notification goes out per delete timeout.
10. **P2, the unit-failure baseline advances on every successful read**,
    whatever the gating.
    - A failed read never initialises or replaces it.
    - Tests: a failed first read, a first read already failed, running →
      failed, and failed → failed across a surface close.
11. **P2, settings flow through the existing writer.**
    - `Panel.qml:19-42` gains `notify` and `showCount` `setting(…)`
      properties, `pushSettings` fields and change handlers.
    - `Menu.qml:51-54,71` gains the same, so opening either surface keeps
      them.
    - `settings.test.js:4` defaults, and explicit `false`, are tested.
12. **P2, bar width.**
    - `BarIconButton` fixes its width to `slotSize`
      (`Ui/BarIconButton.qml:33-45`).
    - `Panel.qml` widens its `implicitWidth` by the label's width when the
      label shows.
    - Checked live with a two-digit count and `•`.
13. **P2, docs.** With no bar placed and the menu closed, outside unit
    changes are not watched. An operation already in flight still notifies
    when it ends. No new gate and no timer.

Revised order: **1, 2, 4, 3, 5, 6, 7**.

## Steps

One commit per step, citing it as `(#61, step N)`.

### 1. Pure logic in `Model.js`

**Files:** `Model.js` and `tests/model/*.test.js`.

Add, each with tests:

- **`suggestName(template, rows)`:**
  - gaps (`shell-1` taken, `shell-3` taken: gives `shell-2`);
  - permanent rows ignored;
  - the 40-character limit, and a long template giving `""`.
- **`followSuggestion(form, prevSuggestion, rows)`:** returns the new name
  when `form.name === prevSuggestion`, and otherwise `form.name`.
- **`glyphLabel({running, pending, streaming, showCount})`**, per the spec's
  table.
- **`notifyArgv(event)`:**
  - for `{kind: "started"|"startFailed"|"deleteTimeout"|"unitFailed", name,
    code?}`;
  - `["notify-send", "-a", "MicroVMs", …]`, with `-u critical` for failures
    and `--wait -A console=Open console` only for `started`;
  - `null` for a name failing `isReportedName`.
- **`newlyFailed(prevUnits, units)`:** names whose `active` became `failed`.
  `prevUnits === null` (the first read) gives `[]`.
- **`consoleWindow(clientsJson, appId)`:** an exact class match, the `t1` vs
  `t1-x` case, bad JSON gives `""`, and an address must match
  `^0x[0-9a-f]{1,16}$`.
- **`focusWindowArgv(address)`**, or `null`.
- **`consoleAppId(name)`** is `"org.omarchy.microvm-console-" + name`.
  - `consoleArgv` (`Model.js:1440`) and `sshArgv` (`Model.js:1492`) gain the
    VM name and use it.
  - `sshArgv(port, sshKey, keys, home, name)`.
  - Grep all callers and update them, with the tests in `commands.test.js`.
- **`actionsFor`** (`Model.js:1617`): a stopped disposable row gets
  `startConsole` on `enter`, enabled only when free. `verbForKey(row, s,
  "enter")` returns `startConsole` there.
- **`SHORTCUTS`:**
  - `enter  e`: "Open the console; on a stopped disposable VM, start it first";
  - add `p`: "Then 1-9: create from that preset".
- **`settingsFor`** (`Model.js:806`) reads `notify` and `showCount` with
  `true` defaults.

**Check:** `node tests/run.js`.

**Traps:**
- The `keys.test.js` drift alarm.
- `form.test.js` caps a key label at 12 characters.
- Argv only, never `sh -c`.

### 2. Quick create and `p`

**Files:** `MicrovmView.qml` (`openForm` `:187`, `handleTextKey` `:432`, the
hint line) and `CreateForm.qml` (the name field, `setValue` for `template`).

- **`openForm("disposable", "name")`** sets `form.name =
  Model.suggestName(form.template, MicrovmState.allRows)` for a new
  disposable create, and records `suggested`.
- **On a template change in the form**, `form.name =
  Model.followSuggestion(…)`, and `suggested` is recomputed.
- **The name `TextField` calls `selectAll()`** when it gets focus while its
  text equals `suggested`.
- **`p` in `handleTextKey`** sets `presetArmed = true` and shows
  `presetLine` in the hint. The next text key goes to `presetIndex`, and a
  digit opens the form and calls `pickPreset` as the empty-state branch does.
  Any other key disarms it.

**Check:** `node tests/run.js` and `nix flake check`.

**Traps:**
- Presets still cannot set `startNow` or the name.
- `openForm` refuses until the upstream verdict; never fill a hidden form.

### 3. Enter on a stopped VM: start, then console

**Tier:** heavy, done by the manager.

**Files:**

- `MicrovmState.qml`:
  - `start(row, thenConsole)` (`:364`) sets `consoleAfter = row.name` when
    `thenConsole` and the stream starts;
  - `streamProcess.onExited` (`:1005`): on code 0, when `consoleAfter`
    equals the name in `streamTitle` (`"run <name>"`), call
    `openConsole(row)`, the step 4 helper;
  - always clear `consoleAfter`;
  - `run()` clears it too, for a newer mutation.
- `MicrovmView.qml`:
  - `dispatch` handles `startConsole` with `MicrovmState.start(row, true)`
    and `setMode("log")`.

**Tests:** `commands.test.js` for `actionsFor` and `verbForKey`, plus a Model
helper `consoleAfterExit(consoleAfter, streamTitle, code)` returning the name
or `""`, with tests.

**Check:** `node tests/run.js`, then live: Enter on a stopped `t1`.

**Trap:** one mutation at a time; the console launch itself never locks.

### 4. Console lookup and focus

**File:** `MicrovmState.qml`. `console_(row)` (`:583`) becomes
`openConsole(row)`:

- start `clientsProcess` (`hyprctl clients -j`, `timeout 2`);
- on exit, `addr = Model.consoleWindow(out, Model.consoleAppId(row.name))`;
- `detach(addr ? Model.focusWindowArgv(addr) : launchArgv)`.

**Check:** `node tests/run.js`, then live: Enter twice on a running `t1`
focuses one window.

**Trap:** a lookup still running when a second Enter arrives is ignored
rather than queued. Quickshell drops a command assigned to a running Process.

### 5. Notifications

**File:** `MicrovmState.qml`.

- **`Component { id: notifier; Process { … } }`**, created with
  `createObject` per `--wait` notification. Its `stdout` `console` calls
  `openConsole`. It is destroyed on exit, and a counter caps it at 4.
- **Other notifications** use `Quickshell.execDetached`.
- **The sources:**
  - `streamProcess.onExited`: started or startFailed, with the name from
    `streamTitle`;
  - the deadline timer: deleteTimeout;
  - `unitsProcess.onExited` (`:756`): `newlyFailed(prevUnits, units)`, then
    `prevUnits = units`, with `prevUnits` starting as `null`.
- **Gating:** each one only when `!root.active` and the `notify` setting is
  on.

**Check:** `node tests/run.js`, then live with the menu closed: a start, and
a failed start (a bad template set with `set-template`).

**Traps:**
- "Nothing polls while every surface is closed": no new timer.
- No command output in any notification text.

### 6. The bar label and settings

**Files:**

- `Panel.qml:84`: `labelText: Model.glyphLabel({ running:
  MicrovmState.counts.running, pending: MicrovmState.counts.pending > 0 ||
  MicrovmState.featureState.serviceQueued, streaming: MicrovmState.streaming,
  showCount: settings.showCount })`. Read how `Panel.qml` gets its settings
  today.
- `manifest.json`: `notify` and `showCount` booleans, default `true`, in the
  existing settings schema style.

**Check:** `node tests/run.js` (`settings.test.js`) and `nix flake check`.

### 7. Docs

**Files:** `README.md`, `docs/usage.md` and `AGENTS.md`.

- **README:** the keys `enter`, `p`; the two settings; notifications; the bar
  label.
- **`docs/usage.md`:**
  - the two-key create;
  - presets with `p`;
  - notifications, and when they don't fire: no bar placed and the menu
    closed;
  - one console per VM.
- **`AGENTS.md`:** add a rule that notification text holds a VM name and a
  fixed phrase, never command output (by hand). Update "Nothing polls while
  every surface is closed" to say notifications ride the existing polls.

**Check:** `nix flake check` (`docs-sync`).

## Deviations recorded during implementation

- **Step 1 (Codex, lead):** `glyphLabel` takes a plain object, not
  destructured parameters, to match the rest of `Model.js`. `logsArgv` and
  the secret terminal now pass full app ids to `tui`.
- **Step 4 (lead):** the row entry keeps its name `console_(row)`.
  `launchConsole(target)` is added beside it rather than renaming it to
  `openConsole`. Focus success is `Model.focusOk(code, stdout)`, which needs
  exit 0 and `ok`.
- **Step 3 (lead):** the target for a just-started VM comes from
  `Model.startedConsoleTarget(name)`, since its row still says stopped.
- **Steps 5 and 6 (Claude worker):** the stream knows its VM through
  `streamVm`, set by every stream start. `Menu.qml` needed no change, because
  `settingsFor` reads the manifest defaults, which include the new keys.
- **agy's diff review (lead):**
  - The template follow only moves on a complete, known template, and never
    blanks the name.
  - `p` with the help sheet open closes the sheet.
  - A console request while a focus runs is dropped.
  - A waiting notification runs under `timeout 300`, so its slot is
    released. A `notify-send` missing from `PATH` would still hold a slot
    until the shell restarts; it is listed as a requirement in the README.

## Tests

```bash
node tests/run.js
nix flake check
nix build && omarchy plugin validate "$(readlink -f result)"
```

Live on the desktop, by AGENTS.md "Verifying live" and the memory note on shell
restarts. Use the Hyprland signature from the directory with `.socket.sock`,
and run the restart in the foreground.

1. **Quick create:** `c`, Enter gives `shell-1`, running.
2. **Presets:** `p`, then `1`, with VMs listed, if a preset exists.
3. **Start then console:** Enter on a stopped `t1` shows the log, then its
   console.
4. **One console:** Enter again on `t1` focuses the same window.
5. **Notifications:** with the menu closed, start `t1` from the CLI and see
   nothing (not ours). Then start it from the bar popup, close the popup at
   once, and see "t1 is running".
6. **Bar label:** `1` while `t1` runs, and `…` during a build.
7. **Settings off:** no label count, and no notification.
8. **Cleanup:** stop, then `nixarchy vm rm` for `t1` and `shell-1` one by
   one; restore the plugin link; check the bar.

## Rollback

Revert the PR. There is no state, no files written, and no migration.
