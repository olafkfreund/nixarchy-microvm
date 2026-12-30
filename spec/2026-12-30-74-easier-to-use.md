---
status: approved
issue: 74
intent: intent/2026-12-30-74-easier-to-use.md
---

# Spec: easier to use, with the mouse and at a glance

Rules live in `Model.js` with Node tests; QML draws them. Line numbers are on
`main` at 8db30fb.

## Design

### D1. Buttons for every step (O1)

Uses the shell's own `Button` and `PanelActionButton`, which the plugin already
uses. Each button calls the function its key calls today, so the lock, the
validation and the questions are the same.

| Where | Buttons |
| --- | --- |
| Header | New VM (plus icon), beside keyboard, refresh and apply |
| Form | Create, Save or Review (named as the key hint names it today), Cancel; on the description, Ask the agent, or Stop asking while it runs |
| Review | Write it, Back |
| Secrets | Import, Clear all (asks first), Back; a click on a source picks it |
| Log | Follow, Back |
| Footer | the general keys, see D2 |

- The keyboard hints stay beside the buttons. In a narrow card they wrap to a
  line of their own.
- The buttons are not in the Tab order, so Tab moves through the fields exactly
  as today. The signing-agent pane already has buttons and keeps its own order.
- **Switches.** A click on the mark (box or arrows) selects the row and changes
  it. A click elsewhere on the row only selects. The mark's target is at least
  as large as a row button.
- **Overview cards.** The row buttons move from beside the name to a line of
  their own. Today eight of them cut the names short ("sha…").

### D2. A footer for the selected VM (O2)

Three parts, top to bottom; the reason line and the error line stay as they are.

1. **The selected VM's keys**, as text: `enter console  s stop  r restart …`.
   `Model.rowLegend(row, state)` builds it from `actionsFor`, so it can only
   name keys that work. It lists the most used first and is cut at the end.
   Its height is fixed by the card's width (two lines when narrow, one when
   wide), so the list does not jump as the highlight moves.
2. **The counts**, as today, plus `3 hidden` when stopped VMs are hidden.
3. **The general keys**, as small buttons: create, describe, apply, log, view,
   hidden, sort, keys, close. `Model.listLegend(state)` returns only those that
   work now.

The first part is text on purpose. The highlight follows the pointer, so on the
way down to a button the pointer would cross other rows and select them. The
mouse uses the buttons on the row itself.

### D3. Icons (O3)

Forwarding gets the fingerprint icon (U+F0237). Secrets keep the key. All new
icons were drawn with the desktop's font and are distinct.

### D4. Secondary text (O4)

`Model.secondaryText(foreground, background)` mixes the text colour into the
background. It starts at 60 % text and goes up in steps of 5 until the contrast
is at least 4.5:1, both on the plain card and on a highlighted row. It never
passes 100 %, so it is never stronger than the main text.

Worked out for the 25 themes Omarchy ships: all reach 4.5:1 in both places, and
none needs the full text colour.

The view computes it once and hands it to the form, log, list and help sheet.
It replaces their five copies of `Qt.darker(foreground, 1.5)` and every
`opacity: 0.65`. No colour is written down; it comes from two theme tokens.

### D5. Duplicate, `d` (O5)

`d`, or its button on the row, opens the create form with a heading that names
the source. `Model.duplicateForm(row, rows)` fills it:

| Copied | Not copied |
| --- | --- |
| kind, template, shares with their read-only or writable mode | disk and state |
| permanent: start at boot, memory, cores, public SSH key | secrets and signing agents |
| | the agent that owns the original |

- **Name:** the original's with the next free number (`web` gives `web-2`,
  `web-2` gives `web-3`), or empty if that is not a valid new name.
- **SSH port:** the next port no listed VM uses, since two VMs cannot share one.
  Empty if the original has none.
- It is a normal create from there: validated, and a permanent VM goes through
  the review, which already warns about writable shares.
- **Not offered** for a VM whose settings the plugin cannot read in full:
  declared in the flake, edited by hand, being removed, an unknown template, or
  an old-style name.

### D6. SSH port and command, `Y` (O6)

- A permanent VM's row shows `SSH port 2222` after its template.
- `Y`, or its button, copies the command `enter` runs, without the terminal
  around it: `ssh -p 2222 -i … -o IdentitiesOnly=yes dev@localhost`. One
  function builds both. It is offered exactly when the console is.
- It names the path of a private key file, never its contents. A home path with
  unusual characters is quoted for the shell.
- `y` still copies the name.

### D7. Out-of-date note (O7)

`Model.staleText(list)` turns the existing stale flags into one line, for
example "May be out of date: the last check of permanent VMs failed." It stands
above the footer with the alert icon, in both list and overview, and goes away
after the next good read. No new read, timer or state.

### D8. Hide and sort, `z` and `n` (O8)

- `z` hides or shows stopped VMs. It starts from the `showStopped` setting and
  then wins over it until the shell restarts.
- `n` switches between today's order and plain name order.
- Both live in the shared state, so the popup and the menu agree. Nothing is
  written to disk.
- The highlight stays on the same VM if it is still listed.

`h` was the obvious key for hiding, but the shell's panel uses it for "left".

### D9. After the agent's reply (O9)

The cursor goes to the name. Enter there means Create, so an impatient second
Enter could create a VM nobody has looked at. The form therefore ignores Enter
for 0.7 s after a reply is filled in, by comparing times, without a timer.

### D10. Documentation (O10)

`SHORTCUTS`, the README key tables and `docs/usage.md` get `d`, `Y`, `z` and
`n`, and describe the buttons.

## Alternatives rejected

- **Buttons in the footer for the selected VM:** the pointer changes the
  selection on its way there (D2).
- **A "more" menu on each row:** another layer to learn, and it hides actions.
- **The theme's `muted` colour for secondary text:** on Catppuccin Latte it is a
  light grey on near-white. It is meant for decoration, not for reading.
- **Saving the hide and sort choice:** decided in the intent (nixarchy#847).
- **Copying the SSH port as it is:** the form would refuse it every time.

## Risks

- **The narrow popup gets crowded.** Nine row buttons and two more footer lines
  leave less room for the list. The live check covers the popup at its smallest
  size and at a larger text size. If it does not fit, the row legend goes first
  there, because the row buttons say the same.
- **Every view changes a little**, and QML has no automated check here. The live
  check goes through each one with the mouse only, then with the keys only.
- **A theme we did not measure** may have text whose own contrast is below
  4.5:1. Secondary text then equals the main text; it cannot do better.
- **Two VMs can end up sharing a writable folder** after a duplicate. The shares
  are visible in the form, and a permanent VM's review warns.

## Verification

- O1: live, mouse only: create, edit, review, ask the agent, import and clear a
  secret, open and leave the log. A click on a switch row selects; a click on
  its mark changes it.
- O2: Node: every key in the legend is one `actionsFor` offers for that row and
  state. Live: the list does not move as the highlight does.
- O3: Node: no two actions of one row share an icon.
- O4: Node: the function on the text and background of all 25 themes, stored as
  a fixture. Live: one dark and one light theme.
- O5: Node: what is and is not copied, the name, the port, and where it is not
  offered. Live: duplicate `t1`.
- O6: Node: the command equals the console's, quoting, and when it is offered.
- O7: Node: the text per flag. Live: with a `systemctl` that fails, first on and
  then off.
- O8: Node: both orders, the hidden count and the kept highlight. Live: both
  keys in one surface show in the other.
- O9: Node: the Enter rule. Live: one real request, Enter pressed twice.
- O10: a new Node test that every key an action or the footer names is in both
  `SHORTCUTS` and the README's key table. Nothing checks this today. Existing
  key tests pass unchanged.

A live check on the owner's desktop, about 15 minutes, comes last and is asked
for first.
