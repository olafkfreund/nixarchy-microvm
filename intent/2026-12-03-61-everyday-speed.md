---
status: draft
issue: 61
author: olafkfreund
---

# Intent: faster everyday use

Closes #61. This is item 2 of the roadmap "what others do better"
(2026-12-03). The research compared us with OrbStack, Podman Desktop,
Docker `sbx`, E2B and others: their common daily actions take one or two
keys, and they tell you when something finishes. Line numbers are on
`origin/main` `60456c6`.

The code touches the same files as PR #60 (#59). Implementation starts after
#60 merges, or rebases onto it.

## Problem

Getting a VM running, and knowing what it is doing, takes more steps and
more watching than it should.

1. **Create needs a name typed every time.**
   - `c` opens the form at an empty Name (`Model.emptyForm`, `Model.js:941-947`).
   - The shortest path to a running disposable VM is `c`, then a typed name,
     then Enter.
2. **Presets are reachable only from an empty list.**
   - Digit keys pick a preset only when the list is empty
     (`Model.startHere`, `Model.js:704`).
   - With VMs listed, it takes `c`, `↑` to the preset row, a digit, and a
     name.
3. **Enter does nothing on a stopped VM.**
   - Enter is the console, which exists only while the VM runs
     (`Model.js:1440`).
   - On a stopped row, the obvious key is dead. You press `s`, watch the
     build, then press Enter.
4. **Nothing tells you when something finishes.**
   - There is no desktop notification anywhere: `notify-send` appears 0
     times in the code.
   - A first build takes a minute or two, and a delete can wait up to 90 s.
   - A permanent unit can fail at any time.
   - With every surface closed, you only find out by opening it again.
5. **The bar glyph says little.**
   - It is dim, accent or urgent (`Panel.qml:88-93`). It doesn't say how
     many VMs run, that an apply is pending, or that a build is going on.
6. **Enter opens a second console for the same VM.**
   - Every console uses one app id, `org.omarchy.microvm-console`
     (`Model.tui`, `Model.js:1307`).
   - The plugin can't tell an open console apart from another, so it
     launches a new one each time.

## Proposed outcome

- **Two keys to a running disposable VM.**
  - `c` pre-fills a free name such as `shell-1`, selected so typing replaces
    it, and Enter creates it and starts it.
  - `p` then `1`–`9` creates from a preset at any time.
- **Enter on a stopped VM starts it, then opens its console** once it is up,
  for disposable VMs. A permanent VM has no console without SSH, so for it
  Enter keeps today's meaning. `s` still starts a VM in the background.
- **Desktop notifications**, one per event, even with every surface closed,
  each with an action to open the log or the console:
  - a build or start finished, or failed;
  - a stop-and-delete gave up;
  - a permanent unit entered `failed`.
- **The bar glyph shows:**
  - how many VMs run;
  - a mark while an apply is pending;
  - a distinct state while a build streams.
- **One console per VM.** Each VM's console has its own app id, and Enter
  focuses it when it is already open.
- **Settings** to turn notifications and the count off. Both are on by
  default.

## Affected

- This plugin only. `Model.js`, `MicrovmState.qml`, `MicrovmView.qml`,
  `Panel.qml`, `manifest.json` (settings), tests, the README and
  `docs/usage.md`.
- Nothing upstream changes. `notify-send` and `hyprctl` are already on every
  nixarchy desktop.

## Constraints

- **"Nothing polls while every surface is closed" holds.** Notifications come
  from what already runs: the bar's slow poll (`MicrovmState.qml:273`,
  `refreshIntervalSec`, 30 s by default) and the end of a running action or
  stream. No new timer runs with the bar and the menu both closed.
- **Argv only.** `notify-send` and `hyprctl` are built in `Model.js` with tests.
  Notification text holds VM names and states only, never command output.
- **One mutation at a time.** "Create and start" and "start then console" hold
  the lock as the existing chains do.
- **The preset rule stays.** A preset is data for `applyAgentReply`, and it
  can't set `startNow`.
- **Keys:** `p` is free in every group. The `?` sheet and the README stay in
  step with `SHORTCUTS`.

## Open questions

1. **Enter on a stopped VM.** Start and then open the console, which I
   recommend? Or start only, with the log, as `s` does?
2. **Unit failures.** Notify only for permanent unit failures, which I
   recommend? Or also when a disposable VM exits on its own?
3. **The count with the bar only.** Show the running count when only the bar
   is placed (no menu), which I recommend? Or never, keeping the glyph alone?
