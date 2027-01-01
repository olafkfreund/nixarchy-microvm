---
status: approved
issue: 61
intent: intent/2026-12-03-61-everyday-speed.md
---

# Spec: faster everyday use

Line numbers are on `origin/main` `60456c6`. The implementation rebases onto
PR #60 once that merges.

## Design

### 1. A free name, so `c` then Enter is two keys

- **`Model.suggestName(template, rows)`** returns `<template>-N` for the
  smallest `N ≥ 1` that no disposable row uses. It returns `""` if the result
  would fail `isVmName(…, "disposable")`.
- **`openForm("disposable", "name")`** fills the name with the suggestion. It
  does this only for a new disposable create: not for an edit, an agent open
  (`i`) or a permanent VM.
- **The template can change the suggestion.** If the name still equals the
  suggestion when the template changes, it follows, so `shell-1` becomes
  `python-1`. A name the user typed is never changed.
- **`CreateForm` selects the Name text** when it gets focus with a suggested
  name, so the first typed key replaces it.
- **Start-now is on by default**, and `startAfterCreate` (`Model.js:1194`)
  already chains create, then a streamed run. So `c`, then Enter, gives a
  running VM.

### 2. `p` then a digit: a preset at any time

- In the list, `p` arms a one-key preset pick.
  - The hint line shows `Model.presetLine` (`Model.js:2047`).
  - The next key goes to `Model.presetIndex` (`Model.js:2043`). A digit opens
    the disposable form and calls `pickPreset`, as the empty-state path does
    (`MicrovmView.qml:372-377`).
  - Any other key disarms it and is otherwise ignored.
- **`p` is hidden** when there are no presets, through `listActions`.
- **The empty-state digits stay as they are.**

### 3. Enter on a stopped disposable VM: start, then the console

- **`actionsFor` adds `startConsole` on Enter** for a stopped disposable row,
  disabled while the lock is held.
- **The view calls `MicrovmState.start(row, true)`**, and opens the log as `s`
  does. The state records `consoleAfter = row.name`.
- **When the console opens:** `streamProcess` exits (`MicrovmState.qml:983`)
  with code 0, and `consoleAfter` matches the started VM. The plugin then
  opens its console through §6.
- **When it doesn't:** any other exit, or a newer mutation, clears
  `consoleAfter`.
- **The chain:** `run --detach` returns once the VM is up and detached
  (nixarchy#762), so exit 0 is the "up" signal; no extra wait is needed.
- **A permanent VM keeps today's Enter.** It has no console without SSH.

### 4. Notifications

- **`Model.notifyArgv(event)`** builds:

  ```text
  notify-send -a MicroVMs [-u critical] [--wait -A console=Open console] <summary> <body>
  ```

  - The summary and body hold only a VM name and a fixed phrase, never
    command output. A name passes `isReportedName` first.
  - The urgency is `critical` only for failures.
- **The events, all decided in `Model.js` with tests:**

  | Event | Where it is seen | Text | Action |
  | --- | --- | --- | --- |
  | A start or build finished | `streamProcess` exit 0 | "t1 is running" | Open console |
  | A start or build failed | `streamProcess` exit ≠ 0 | "t1 failed to start (exit N)" | none |
  | A delete gave up | the deadline timer | "t1 did not stop within 90 s; nothing was deleted" | none |
  | A permanent unit failed | a units read where the unit's previous state was not `failed` | "p1 failed" | none |

- **Only when no surface is open** (`!root.active`). An open surface already
  shows all of this.
- **Unit failures come from transitions.**
  - `Model.newlyFailed(prevUnits, units)` compares two successive reads.
  - The first read after load never notifies, since a failure that predates
    the plugin is not news.
  - These reads happen only when the bar polls (`background`, every
    `refreshIntervalSec`, 30 s by default) or a surface is open. No new
    timer runs.
- **The action runs in a Process created per notification.**
  - It uses `--wait`, and stdout `console` opens the console through §6.
  - At most 4 wait at once; a fifth is sent without an action.
  - Notifications without an action go through `execDetached`.
- **The `notify` setting** (default on) turns all of them off.

### 5. The bar glyph

- **`BarIconButton.labelText`** (Omarchy's `shell/Ui/BarIconButton.qml:14`)
  carries `Model.glyphLabel({running, pending, streaming, showCount})`:

  | State | Label |
  | --- | --- |
  | 2 VMs running | `2` |
  | An apply pending | a `•` after the count, or alone |
  | A build streaming | `…` in place of the count |
  | `showCount` off, nothing pending, no build | empty |

- **The tooltip keeps `summaryText`.**
- **The `showCount` setting** (default on) hides the count only; the pending
  mark and the build mark stay.

### 6. One console per VM

- **The app id is per VM:** `org.omarchy.microvm-console-<name>`, for both the
  disposable console and the permanent SSH console.
- **Opening a console is a lookup first.**
  - A Process runs `hyprctl clients -j`.
  - `Model.consoleWindow(json, appId)` returns the address of a window whose
    `class` equals the app id exactly. That's exact, so `t1` never matches
    `t1-x`.
  - If found: `["hyprctl", "dispatch", "hl.dsp.focus({ window = \"address:<addr>\" })"]`,
    with the address checked against `^0x[0-9a-f]{1,16}$`.
  - Otherwise: the existing launch argv.
- **The lookup has a 2 s budget.** A failed or slow lookup launches as today.

### 7. Settings and keys

- **`manifest.json` gains `notify` and `showCount`** (both booleans, default
  `true`). `Model.settingsFor` reads them.
- **`SHORTCUTS` gains:**
  - `p` "Then 1-9: create from that preset";
  - `enter` text: "Open the console; on a stopped disposable VM, start it
    first".

## Alternatives rejected

- **`omarchy-launch-or-focus-tui` for one console per VM.** It matches the
  app id as a regex at word boundaries (`omarchy-launch-or-focus:12`), so the
  console of `t1-x` would be focused for `t1`.
- **A notification daemon of our own, or a timer while closed.** It breaks
  "nothing polls while every surface is closed". The bar's poll already runs
  when the bar is placed. With no bar and no open menu, nothing is watched,
  and the docs say so.
- **Making the name optional with an auto-name at submit.** Showing the name
  before Enter keeps the review honest and costs nothing.
- **Starting on Enter without opening the console.** That is `s`. The owner
  chose start-then-console.

## Risks

- **Notification actions need a server that supports them.** Omarchy's
  supports them. On another server, `--wait` returns at once with no output,
  and nothing happens.
- **The focus dispatcher syntax is Hyprland's Lua form.** The form used here
  is the one Omarchy itself uses first (`omarchy-launch-or-focus:15`). An
  older Hyprland without it gets a new console instead of focus. That's
  harmless.
- **Count width.** The bar gets wider by one or two characters while VMs run.
  `showCount` turns that off.
- **Hosts:** the desktop and the laptop run the plugin. A plugin update only, with no
  rebuild.

## Verification

- `node tests/run.js`, with new tests:
  - `suggestName`: gaps and collisions, the 40-character limit, and template
    changes.
  - `presetIndex` through `p`.
  - `actionsFor`: `startConsole` on Enter for stopped disposable rows only,
    disabled under the lock.
  - `notifyArgv`: each event, urgency, the action flag, and that no output is
    ever included.
  - `newlyFailed`: the first read is silent; there is a running → failed
    transition; failed → failed is not news.
  - `glyphLabel`: the table above.
  - `consoleWindow`: an exact class, the `t1` / `t1-x` case, bad JSON, and a
    bad address.
- `nix flake check`, `nix build` and `omarchy plugin validate`.
- **Live on the desktop, by AGENTS.md "Verifying live":**
  - `c`, Enter: `shell-1` runs.
  - `p`, then `1`: from a preset with VMs listed.
  - Enter on stopped `t1`: the build log, then its console.
  - Enter again: the same window is focused, not a second one.
  - With the menu closed, stop-and-delete a VM that won't stop: one
    notification.
  - The bar label shows `1` while `t1` runs and `…` during a build.
  - Both settings off: no notifications and no count.
  - Clean up `t1` and `shell-1`, then check the bar is healthy.
