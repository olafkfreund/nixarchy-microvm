---
status: approved
issue: 74
spec: spec/2026-12-30-74-easier-to-use.md
tiers:
  1: "standard — a colour formula and icons in Model.js, with Node tests on 25 themes"
  2: "standard — form prefill and one new command text in Model.js, with Node tests"
  3: "standard — footer, note, sort and Enter rules in Model.js, with Node tests"
  4: "standard — five QML files take one colour from the view; no logic"
  5: "standard — QML wiring of steps 2 and 3, checked live in step 8"
  6: "standard — buttons that call existing functions, checked live in step 8"
  7: "light — documentation, with a new Node test on the key tables"
  8: "standard — live check on the desktop with disposable VMs t1 and t2"
reviewers:
  - codex          # plan review (agent-team: plan reviewer)
  - codex (diff)   # diff review after step 8: Claude implements, so another provider reviews
files:
  - Model.js
  - MicrovmState.qml
  - MicrovmView.qml
  - CreateForm.qml
  - LogView.qml
  - ShortcutSheet.qml
  - VmList.qml
  - StepBar.qml                      # new: a key hint with its buttons
  - flake.nix                        # StepBar.qml in the package; README.md in the test sandbox
  - tests/fixtures/theme-colors.json # new: text and background of 25 themes
  - tests/model/*.test.js
  - README.md
  - docs/usage.md
  - AGENTS.md                        # Layout table: StepBar.qml
  - plan/2026-12-30-74-easier-to-use.md
dependencies: []
---

# Plan: easier to use, with the mouse and at a glance

All steps stay with the manager: each builds on the one before, so there is no
`coders:` entry. Line numbers are on `main` at 8db30fb.

## Approved decisions (from the intent and spec)

- No existing key changes. New: `d` duplicate, `Y` copy the SSH command, `z`
  hide or show stopped VMs, `n` sort by name. (`h` belongs to the shell's panel.)
- A button calls the function its key calls: same lock, checks and questions.
  Buttons are not in the Tab order.
- A click on a switch's mark changes it; a click elsewhere on its row selects.
- The selected VM's keys are text, not buttons: the pointer would select other
  rows on its way to them. Fixed height, so the list does not jump.
- Secondary text is the theme's text mixed into its background, from 60 % up in
  steps of 5 until it reaches 4.5:1 on the plain and the highlighted row.
- A duplicate copies settings only: no disk, secrets, signing agents or owner.
  It gets the next free name and SSH port, and nothing is created until the user
  confirms.
- `z` and `n` last until the shell restarts; nothing is written to disk.
- After an agent reply the cursor is on the name, and Enter is ignored for 0.7 s.
- If the popup has no room, the selected VM's key line goes first there.
- The captures are not retaken in this release.

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 every step can be done with the mouse | step 8, mouse only | pre-merge |
| O2 the footer lists the selected VM's keys | Node tests on `rowLegend`; step 8 | pre-merge |
| O3 forwarding and secrets have different icons | Node test over every row kind | pre-merge |
| O4 secondary text reaches 4.5:1 and is never stronger than the text | Node test on 25 themes; step 8 | pre-merge |
| O5 duplicate copies settings only, and creates nothing by itself | Node tests; step 8 | pre-merge |
| O6 the SSH port shows, and the command can be copied when the console is offered | Node tests | pre-merge |
| O7 an out-of-date list says so, and stops saying so | Node tests; step 8 | pre-merge |
| O8 one key hides stopped VMs, one changes the order | Node tests; step 8 | pre-merge |
| O9 after a reply the cursor is on the name and Enter does not ask again | Node test; step 8 | pre-merge |
| O10 old keys unchanged, new keys documented | existing key tests; new README test | pre-merge |

## Steps

Steps 1 to 3 write the tests first, in `tests/model/easier.test.js`, and record
the failing run.

1. `Model.js`: `Glyph` (6-25) and a new `secondaryText` (D3, D4).
   - Glyphs: `forwarding` F0237, `duplicate` F0334, `copySsh` F08A9.
     `startForwarding` (1905) uses `forwarding`.
   - `secondaryText(fg, bg)` takes and returns `{r, g, b}` from 0 to 1. The
     highlighted row is taken as 12 % text over the background.
   - Fixture: name, text and background of the 25 shipped themes.
   → verify by `node tests/run.js`: on every theme at least 4.5 in both places
   and no stronger than the text; no two actions of a row share an icon.
   Deps: none
   Traps: Model.js is pure, so no Qt calls; no hex colour in `Model.js`.
2. `Model.js`: duplicate and SSH (D5, D6).
   - `duplicateForm(row, rows)`: from `emptyForm`, `editing` unset. Shares are
     always copied, with their mode. Name: strip a trailing `-N`, take the next number
     free among VMs of that kind, `""` if `isVmName` refuses it. Port: the next
     from the original's up to 65535 that no permanent row has, else `""`.
   - `canDuplicate(row, state)`: false for an old-style name, a template shown as
     "?", a permanent row that is not `managed`, and a row with shares when
     `state.shares` is off, so shares are never dropped unseen. A template that
     has left the catalogue is caught by the form, which has it.
   - Split `sshArgv` (1760): `sshCommand(port, key, keys, home)` returns the ssh
     part, and `sshArgv` puts the terminal around it. `sshCommandText` joins it,
     putting single quotes around a part with a character outside
     `[A-Za-z0-9@%+=:,./_-]`, and writing a quote inside it as `'\''`. It refuses
     nothing, so an offered `Y` always has a text. `copyTextArgv(text)` is `wl-copy --trim-newline -- <text>`.
   - `actionsFor` (1889): `duplicate` on `d`, never waits for the lock, like `c`;
     `copySsh` on `Y`, exactly where the permanent `console` is offered. The
     permanent one needs `pkgScript`. `portText(row)`: "SSH port N" or "".
   - `SHORTCUTS` (35) gets `d` and `Y`.
   → verify by `node tests/run.js`: what is and is not copied; the name and port
   rules, a full port range included; where neither action is offered; a
   writable share with the feature off. The copied text, read back by a real
   `sh` through `printf`, gives the console's arguments exactly: with a key,
   with no matching key, and with a home path that has a space and a quote.
   Deps: 1
   Traps: argv arrays only; the text is copied, never run; existing exact
   action-list tests change by the additions only.
3. `Model.js`: footer, note, order and Enter (D2, D7, D8, D9).
   - `rowLegend(row, state, view)`: enabled actions only, in the order enter s r
     m d f t l x Y y, as `key label` with one word or two each. `view` is
     `{active, presetArmed}`: "" when no row is highlighted yet or a preset key
     is awaited, because row keys do nothing then.
   - `listLegend(state, view)`: `[{key, label, act}]` for create, describe,
     preset, apply, log, view, "running only" or "show all", sort, keys, close.
     Only what works now, from `listActions`. While a preset is awaited it is the
     presets themselves and Cancel, so the mouse can choose one.
   - `footerText(rows, hidden)` adds "N hidden". `emptyText` names `z` when only
     stopped VMs exist.
   - `staleText(list)` over `staleList`'s names (2699): "" when none.
   - `rowsFor(rows, home, byName)`: plain name order, then kind.
   - `enterTooSoon(filledAt, now)`: true from 0 up to 700 ms after.
   - `SHORTCUTS` gets `z` and `n`.
   → verify by `node tests/run.js`: the exact legend for each kind and runtime,
   for no highlight and for an awaited preset; both orders, with the highlight
   on the same `kind:name` after a change; the hidden count with stopped,
   failed, pending and filtered rows; the text per stale flag; the Enter limits,
   a clock that went back included.
   Deps: 2
   Traps: the `mutating` line and `footerLine` keep their behaviour.
4. QML colours (D4): `MicrovmView.qml:17` computes `dim` once from its text
   colour and `Commons.Color.popups.background`. `CreateForm.qml:31`,
   `LogView.qml:22`, `ShortcutSheet.qml:20` and `VmList.qml:41` take it as a
   property. The five `opacity: 0.65` key hints use it and lose the opacity.
   No text is faded as a whole any more: the pending row and card (VmList 206,
   400) drop `opacity: 0.7`, since the pulsing dot and "starting…" say it, and
   the description being sent (CreateForm 394) uses `dim` instead of 0.45.
   Disabled icons keep theirs.
   → verify by `git grep -n 'Qt.darker\|opacity: 0.65\|? 0.7 :\|? 0.45 :' -- '*.qml'`
   finding nothing, `nix flake check`, `qmllint` without syntax errors
   Deps: 1
   Traps: `(checked: colours)`; every use of the four files passes `dim`.
5. QML state and list (D2, D5 to D8).
   - `MicrovmState.qml`: `stoppedChoice` (unset, true or false) over the setting
     (22); `sortByName`; `rows` (203) and `allRows` (201) follow;
     `copySsh(row)` beside `copyName` (759), refused unless `actionFor` offers
     it. `status` reports both choices.
   - `MicrovmView.qml`: keys `z` and `n` in `handleTextKey` (568); `d` and `Y`
     join the row keys (611), and `dispatch` handles both verbs; `openDuplicate`
     like `openEdit`. Footer (1320-1392): note, row legend, counts, `listLegend`
     as small `Button`s in a `Flow`. A New VM button in the header (709), only in
     the list and only when `listActions.create`, so it cannot replace a form
     being filled in.
   - `CreateForm.qml`: `startDuplicate(row)` like `startEdit` (115), title
     "New VM, like NAME", cursor on the name.
   - `VmList.qml`: the port text on both layouts; on cards, `ActionButtons` (224)
     on their own line, and `cardHeight` (49) grows by that line.
   → verify by `node tests/run.js`, `nix flake check`, `qmllint`; behaviour in
   step 8
   Deps: 3, 4
   Traps: no new timer or poll; `d` on a VM that vanished does nothing; the row
   legend's height depends on the width alone; `chromeHeight` must not depend on
   the body height (binding loop).
6. QML buttons (D1, D9).
   - `StepBar.qml`: `hint`, `dim`, and `actions` as `[{text, enabled, run}]`. One
     line if both fit, else the buttons go below. Its height follows from
     implicit sizes only. Buttons are not focusable.
   - Form (597-625): Create, Save or Review → `submit()`; Cancel →
     `canceled()`; Ask the agent → `describeRequested`; Stop asking →
     `cancelAgentRequested`, both only when the description field exists.
     `formChrome` (92) counts the bar. On the preset row each preset is a button
     that calls `pickPreset`.
   - Review (947): Write it → `submitForm(reviewForm)`, disabled when there are
     no commands to run; Back. Secrets (1158): Import, Clear all, Back; three
     source texts, each clickable. Log (127): Follow, Back.
   - Switch marks (426): a click area at least `Style.space(22)` square, above
     the selecting one (402), that calls `moveFieldTo` and then `activate`.
   - Agent reply (816-833): cursor to the name, `filledAt` set after `begin()`;
     Enter in `navKey` is swallowed while `enterTooSoon`.
   - `flake.nix`: `StepBar.qml` in `files` (15).
   → verify by `nix flake check` (`files-list`), `qmllint`; behaviour in step 8
   Deps: 5
   Traps: "Clear all" keeps its question; the help sheet still covers and holds
   the keyboard; a click on Cancel ends an agent call as Esc then Esc does.
7. Docs (D10): README key tables, `docs/usage.md` (buttons, duplicate, SSH
   command, hide and sort, the note), `AGENTS.md` layout row. A Node test that
   every key named by `actionsFor` and `listLegend` is in `SHORTCUTS` and in the
   README's key table. `flake.nix` (89): the check copies `README.md` beside the
   tests, or that test cannot run there.
   → verify by `node tests/run.js` (red before the README change), `nix flake check`
   Deps: 6
   Traps: never the words of the `pacman` check.
8. Live check, `AGENTS.md` "Verifying live", on an empty workspace. About 15
   minutes; ask the owner first.
   - Setup: save the VM list, `apps.nix`, `services.nix` and `shell.json`. Stop if
     any `t*` name to be used exists. Create `t1` (running) and `t2` (stopped)
     from a terminal, and a `p1` line with nixarchy.pkg's writer. Log every
     `nixarchy-vm`, `nixarchy-pkg` and `claude` command line.
   - The popup needs the bar widget, which the owner's bar does not have. Add it
     to `shell.json` while the shell is stopped and put the original back at the
     end. Without the real popup the popup checks stay open, and so does the PR.
   - Mouse only: create `t3` with New VM; create from a temporary preset, from
     the footer and from the form's row, and cancel; edit `t2`'s template; edit
     `p1`'s memory, review it, go back, review again and press Write it (one
     `opt replace`, the new value in the line); ask the agent and stop it; import
     a made-up secret into `t1` through the terminal source and clear it; open
     and leave the log.
   - A click on the Start it now row selects; a click on its box changes it. The
     same for the kind.
   - Duplicate `t1`: the form shows its settings and the next free name. Cancel:
     nothing created.
   - One real agent request, then Enter twice at once when the reply lands: the
     cursor is on the name, the log shows one `claude` call and no create. After
     a second, Enter creates that one VM.
   - The list stays still while the highlight moves over running, stopped and
     permanent rows. Popup and menu at text size 12 and one size larger.
   - `z` and `n` in the menu show in the popup, and the highlight stays on its VM.
   - While `t1` restarts from one surface, Create in the other is refused as busy.
   - With a `systemctl` in front that fails on demand: the note appears, and
     goes away when it works again.
   - Keys only: create, edit, review, secrets and log as before.
   - One light and one dark theme: secondary text reads clearly, also on a row
     that is starting. The owner's theme is put back.
   - Teardown, also after an early stop: remove `p1`, the preset and every VM the
     log shows this test created, which takes the made-up secret with it.
   → verify by each result above; then the VM list, `apps.nix`, `services.nix`
   and `shell.json` equal to the saved ones apart from other sessions' VMs, the
   owner's plugin link back, and a healthy bar
   Deps: 7
   Traps: never `nixarchy-apply`; touch no VM this test did not create; select
   rows by filter; change files only while the shell is stopped; control lapses
   after 10 minutes without use.

## Not proven before the merge

- `Y` against a real permanent VM: this host declares none. Node proves the text
  equals the command `enter` runs.
- Themes that Omarchy does not ship.

## Post-merge

1. Retake the captures after release 3, as its own task.

## Tests

`node tests/run.js` (238 today, all still passing, plus the new ones),
`nix flake check`, `nix flake check --all-systems --no-build`, and
`omarchy plugin validate` on a fresh clone.

## Rollback

Revert the merge commit. Nothing on disk changes format, so an older version
reads everything this one leaves behind.

## Deviations

- Step 5: the shell's key catcher takes `l` as "right" and `X` as "delete", so
  neither documented key reached the plugin. The footer names `l`, so the view
  now takes both first (`earlyKeys`). `x`, Delete and the arrows are unchanged.
- Steps 3 and 5: `listLegend` returns `{key, label}` without `act`. A footer
  button presses its key, so the two cannot differ.
- Step 5: while `p` waits, the line above the counts asks "Start from which
  preset?", since the buttons now name the presets.
- Step 6: the description box is read-only while the agent works, no longer
  disabled. Enabling it again took the focus back from the name (O9).
- Step 6: the reason line above the counts keeps one line of height when it is
  empty, so the card holds its size while the highlight moves (O2). Only a
  reason that wraps, such as an old-style name in the popup, still adds a line.
- Steps 5 and 6, found while preparing step 8: in a card too narrow for nine
  buttons beside the text (large text in the popup), a list row puts them on a
  line of their own, as the overview cards do. They cut names to one letter.
- After the diff review: the row legend stands above the hairline, outside the
  footer block, so a short screen can leave it out without a binding loop.
- Step 8, done offscreen instead of on the desktop, with the shell's own
  components and stand-in commands: presets, the secret source and Clear all by
  mouse, the out-of-date note, a light theme, larger text, and the exact height
  while the highlight moves. The owner's theme was not switched.
- Step 8, not done: storing a made-up secret. The Import button opened the
  terminal on the desktop, but typing there needed a second approval that nobody
  answered. That part of the code is unchanged.

## Evidence

- 1: `node tests/run.js` → 238 passed, 2 failed before the change (O3, O4); 240 passed, 0 failed after
- 2: `node tests/run.js` → 240 passed, 4 failed before the change (O5, O6); 244 passed, 0 failed after. Four older action lists gained `duplicate` and `copySsh` only
- 3: `node tests/run.js` → 244 passed, 5 failed before the change (O2, O7, O8, O9); 249 passed, 0 failed after
- 4: `git grep -c 'Qt.darker\|opacity: 0.65\|? 0.7 :\|? 0.45 :' -- '*.qml'` → no match; `nix flake check` → all checks passed
- 4: `qmllint` on the 8 QML files → no syntax errors. Run after the commit, on the same files: the first run had a wrong tool path and checked nothing
- 5: `node tests/run.js` → 249 passed, 0 failed; `nix flake check` → all checks passed; `qmllint` on the 8 QML files → no syntax errors
- 5: `qmltestrunner` with the shell's own PanelKeyCatcher → before: `l` gives "move 1,0", `X` gives "delete"; with the forward: both reach the list, `x` still deletes, → still moves, and a blocked catcher passes neither
- 6: `nix flake check` → all checks passed, `files-list` included; `qmllint` on the 9 QML files → no syntax errors
- 6: the real view in an offscreen Quickshell, with stand-in commands and real mouse and key events → 47 checks passed (28 mouse, 19 keys). First run: 3 real failures (focus after an agent reply, twice; height changing with the highlight), fixed in this step
- 7: `node tests/run.js` → 249 passed, 1 failed before the README change (`d` is not in the README); 250 passed, 0 failed after; `nix flake check` and `nix flake check --all-systems --no-build` → all checks passed
- 8: offscreen, before the live part: the note appears when the reads fail and goes away when they work again, with the rows kept; Create while another change runs → refused as busy, the form stays; pictures with flexoki-light and with everforest at text size 15 looked at
- 8: on the desktop, real popup and menu: `t3` created by mouse, stopped as chosen (a click on the label selected, on the box changed it); `p1` edited through Review and Write it → one `opt replace`, 1536 in the line, not applied; `t1` duplicated as `t1-2` and cancelled; one real `claude` call, two Enters at the reply → no VM, the cursor on the name, a later Enter → `t4` only
- 8: `z` and `n` set in the popup showed in the menu; Create in the popup while the menu restarted `t1` → "Busy: restarting t1", the form kept; `l` opened the log terminal
- 8: teardown → `t1` to `t4` and `p1` removed; `apps.nix`, `services.nix` and `shell.json` identical to the copies, the owner's link back, bar healthy, no plugin warning in the shell log
- O1: steps 5, 6 and 8 above
- O2: Node tests on `rowLegend` and `listLegend`; step 8
- O3: Node test on the icons
- O4: Node test on 25 themes; pictures in step 8
- O5: Node tests on `duplicateForm`; step 8
- O6: Node test that reads the copied text back through `sh`
- O7: Node test on `staleText`; step 8, offscreen
- O8: Node tests on both orders and the hidden count; step 8
- O9: Node test on `enterTooSoon`; step 8
- O10: Node test on SHORTCUTS and the README

## Review triage

- codex r1: 8 findings
- codex r1 F1 [blocker] the README test cannot run in nix flake check, which does not copy README.md => fixed (step 7)
- codex r1 F2 [blocker] duplicate can drop shares unseen when the shares feature is off, and has no template catalogue => fixed (step 2)
- codex r1 F3 [blocker] Y can be offered and copy nothing when the home path holds a quote => fixed (step 2, checked through a real sh)
- codex r1 F4 the live check can pass without the real popup, the Write button or the focus after a reply => fixed (step 8)
- codex r1 F5 New VM could replace a form being filled in, and the mouse cannot choose a preset => fixed (steps 3, 5 and 6)
- codex r1 F6 a starting row fades all its text, below 4.5:1 even for the main text on 3 themes => fixed (step 4; measured here)
- codex r1 F7 the legend and hide or sort tests miss no highlight, an awaited preset, the hidden count and the kept highlight => fixed (step 3)
- codex r1 F8 the live check has no setup or teardown for its VMs => fixed (step 8)
- codex-diff r1: 5 findings
- codex-diff r1 F1 a share the plugin cannot parse is dropped from a duplicate unseen => fixed (Model.js: such a VM is not offered duplicate; test)
- codex-diff r1 F2 on a short popup the row legend takes the list's room => fixed (Model.legendFits; test, and checked offscreen at 380 px)
- codex-diff r1 F3 a name ending in more than six digits gets a second suffix => fixed (up to 15 digits; a longer number still gets -2)
- codex-diff r1 F4 the hidden count is not tested with pending or filtered rows => fixed (Model.hiddenCount, used by the view; test)
- codex-diff r1 F5 the README says the mouse can do everything => fixed (README.md)
