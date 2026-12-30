---
status: draft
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
  - flake.nix                        # StepBar.qml in the package's files list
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
   - `duplicateForm(row, rows, state)`: from `emptyForm`, `editing` unset. Shares
     only when `state.shares`. Name: strip a trailing `-N`, take the next number
     free among VMs of that kind, `""` if `isVmName` refuses it. Port: the next
     from the original's up to 65535 that no permanent row has, else `""`.
   - `canDuplicate(row, templates)`: false for an old-style name, a template not
     in the catalogue for that kind, and a permanent row that is not `managed`.
   - Split `sshArgv` (1760): `sshCommand(port, key, keys, home)` returns the ssh
     part, and `sshArgv` puts the terminal around it. `sshCommandText` joins it,
     putting single quotes around a part with a character outside
     `[A-Za-z0-9@%+=:,./_-]`, and returns `""` if one holds a quote or a control
     character. `copyTextArgv(text)` is `wl-copy --trim-newline -- <text>`.
   - `actionsFor` (1889): `duplicate` on `d`, never waits for the lock, like `c`;
     `copySsh` on `Y`, exactly where the permanent `console` is offered. The
     permanent one needs `pkgScript`. `portText(row)`: "SSH port N" or "".
   - `SHORTCUTS` (35) gets `d` and `Y`.
   → verify by `node tests/run.js`: what is and is not copied; the name and port
   rules, a full port range included; where neither action is offered; the
   copied text equals the console's command; a home path with a space.
   Deps: 1
   Traps: argv arrays only; the text is copied, never run; existing exact
   action-list tests change by the additions only.
3. `Model.js`: footer, note, order and Enter (D2, D7, D8, D9).
   - `rowLegend(row, state)`: enabled actions only, in the order enter s r m d f
     t l x Y y, as `key label` with one word or two each.
   - `listLegend(state)`: `[{key, label, act}]` for create, describe, preset,
     apply, log, view, hide or show stopped, sort, keys, close. Only what works
     now, from `listActions`.
   - `footerText(rows, hidden)` adds "N hidden". `emptyText` names `z` when only
     stopped VMs exist.
   - `staleText(list)` over `staleList`'s names (2699): "" when none.
   - `rowsFor(rows, home, byName)`: plain name order, then kind.
   - `enterTooSoon(filledAt, now)`: true from 0 up to 700 ms after.
   - `SHORTCUTS` gets `z` and `n`.
   → verify by `node tests/run.js`: every legend key is one `actionsFor` offers,
   for every kind and state; both orders; the text per stale flag; the Enter
   limits, a clock that went back included.
   Deps: 2
   Traps: the `mutating` line and `footerLine` keep their behaviour.
4. QML colours (D4): `MicrovmView.qml:17` computes `dim` once from its text
   colour and `Commons.Color.popups.background`. `CreateForm.qml:31`,
   `LogView.qml:22`, `ShortcutSheet.qml:20` and `VmList.qml:41` take it as a
   property. The five `opacity: 0.65` key hints use it and lose the opacity.
   → verify by `git grep -n 'Qt.darker\|opacity: 0.65' -- '*.qml'` finding
   nothing, `nix flake check`, `qmllint` without syntax errors
   Deps: 1
   Traps: `(checked: colours)`; every use of the four files passes `dim`.
5. QML state and list (D2, D5 to D8).
   - `MicrovmState.qml`: `stoppedChoice` (unset, true or false) over the setting
     (22); `sortByName`; `rows` (203) and `allRows` (201) follow;
     `copySsh(row)` beside `copyName` (759), refused unless `actionFor` offers
     it. `status` reports both choices.
   - `MicrovmView.qml`: keys `z` and `n` in `handleTextKey` (568); `d` and `Y`
     join the row keys (613), and `dispatch` handles both verbs; `openDuplicate`
     like `openEdit`. Footer (1320-1392): note, row legend, counts, `listLegend`
     as small `Button`s in a `Flow`. A New VM button in the header (709).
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
     `formChrome` (92) counts the bar.
   - Review (947): Write it → `submitForm(reviewForm)`, disabled when there are
     no commands to run; Back. Secrets (1158): Import, Clear all, Back; three
     source texts, each clickable. Log (127): Follow, Back.
   - Switch marks (426): a click area at least `Style.space(22)` square, above
     the selecting one (402), that calls `moveFieldTo` and then `activate`.
   - Agent reply (816-833): cursor to the name, `filledAt` set after `begin()`;
     Enter in `navKey` is swallowed while `enterTooSoon`.
   - `flake.nix`: `StepBar.qml` in `files`.
   → verify by `nix flake check` (`files-list`), `qmllint`; behaviour in step 8
   Deps: 5
   Traps: "Clear all" keeps its question; the help sheet still covers and holds
   the keyboard; a click on Cancel ends an agent call as Esc then Esc does.
7. Docs (D10): README key tables, `docs/usage.md` (buttons, duplicate, SSH
   command, hide and sort, the note), `AGENTS.md` layout row. A Node test that
   every key named by `actionsFor` and `listLegend` is in `SHORTCUTS` and in the
   README's key table.
   → verify by `node tests/run.js` (red before the README change), `nix flake check`
   Deps: 6
   Traps: never the words of the `pacman` check.
8. Live check, `AGENTS.md` "Verifying live", with new VMs `t1` and `t2`, on an
   empty workspace. About 15 minutes; ask the owner first.
   - The owner's bar has no microvm widget. Add it to a copy of `shell.json`
     while the shell is stopped, and put the original back at the end. If the
     owner would rather not, the popup is checked in the narrow card only and
     that is reported.
   - Mouse only: create `t1`; edit `t2`'s template; ask the agent and stop it;
     ask again and read the result; import a made-up secret into `t1` through
     the terminal source and clear it; open and leave the log; review a
     temporary `p1` line and go back.
   - A click on the Start it now row selects; a click on its box changes it. The
     same for the kind.
   - Duplicate `t1` to `t2`'s next name and cancel: nothing created.
   - The list stays still while the highlight moves over running, stopped and
     permanent rows. Popup and menu at text size 12 and one size larger.
   - `z` and `n` in the menu show in the popup.
   - With a `systemctl` in front that fails on demand: the note appears, and
     goes away when it works again.
   - After a reply, Enter twice at once creates nothing.
   - Keys only: create, edit, review, secrets and log as before.
   - One light and one dark theme: secondary text reads clearly. The owner's
     theme is put back.
   → verify by each result above, then `apps.nix`, `services.nix` and
   `shell.json` identical to their copies, the owner's plugin link back, and a
   healthy bar
   Deps: 7
   Traps: never `nixarchy-apply`; no VM other than `t1`, `t2` and their
   duplicates; select rows by filter; change files only while the shell is
   stopped; control lapses after 10 minutes without use.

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

None yet.

## Evidence

## Review triage
