---
status: draft
issue: 74
author: olafkfreund
---

# Intent: easier to use, with the mouse and at a glance

Release 2 of the December roadmap. Release 1 was the bug fixes (#72).

## Problem

The plugin is quick for someone who knows its keys. For everyone else:

1. **The mouse cannot finish a job.** No button creates a VM. The form, the
   review and the log have no button to create, ask the agent, write, cancel or
   go back; each needs a key. A click on a switch or on the VM kind only selects
   it; `space` changes it.
2. **The footer does not help with the selected VM.** It always shows the same
   general keys. What `s`, `f` or `m` would do to this VM is only in the help
   sheet or in a tooltip.
3. **Two buttons look the same.** Signing-agent forwarding and secrets share one
   key icon, side by side.
4. **Secondary text is hard to read on some themes.** It is the text colour made
   darker. On 6 of Omarchy's 20 dark themes that gives a contrast below 4.5:1
   (Everforest 3.4). On all 5 light themes it comes out darker than the main
   text, so it stands out instead of stepping back. The key legend falls to 3.0
   on Rosé Pine.
5. **A similar VM means typing it all again.** Nothing copies an existing VM's
   settings into a new form.
6. **A permanent VM's SSH port is not on its row**, and there is no way to copy
   the command that connects to it.
7. **The list can be old without saying so.** When a read fails, the last good
   list stays. The plugin knows this, but only reports it to `status`.
8. **Showing or hiding stopped VMs means editing a settings file.** The sort
   order cannot be changed at all.
9. **After the agent fills the form, Enter asks it again.** The cursor stays on
   the description, so the natural next key repeats the call instead of moving
   on to check the result.

## Proposed outcome

- **O1.** Every step of create, edit, review, agent request, secrets and log can
  be done with the mouse alone, apart from typing text.
- **O2.** The footer lists the main keys that work on the selected VM, and
  changes with it.
- **O3.** Forwarding and secrets have different icons.
- **O4.** On every theme Omarchy ships, secondary text and the key legend have a
  contrast of at least 4.5:1 and are never stronger than the main text.
- **O5.** One key and one button open the create form filled with the selected
  VM's settings and a new name. It copies settings only: no disk, no secrets,
  no signing-agent choice. Nothing is created until the user confirms.
- **O6.** A permanent VM's row shows its SSH port, and one action copies the
  command that connects to it, whenever the console is offered.
- **O7.** When what is shown may be out of date, the panel says so in words, and
  the note goes away after the next good read.
- **O8.** One key shows or hides stopped VMs, and one changes the sort order.
- **O9.** After the agent fills the form, the cursor is on the name, and Enter
  does not repeat the call.
- **O10.** Every existing key still does what it does today. The README key
  tables, `docs/usage.md` and the help sheet describe the new ones.

## Affected users and systems

- Everyone who uses the bar popup or the menu.
- `Model.js` (actions, footer, legend, colours, form prefill) with Node tests;
  the QML views for buttons and drawing; `README.md` and `docs/usage.md`.
- The captures in `docs/img` will be out of date. Retaking them needs the
  owner's desktop and is its own task.

## Constraints

- No existing key changes its meaning.
- Colours come from theme tokens only, and none is written into the code.
- A button does the same as its key, through the same lock and the same
  questions. No button skips a confirmation.
- The buttons fit the narrow bar popup as well as the wide menu.
- No new timer or poll, and no new external command.
- One VM's secrets and signing agents are never carried over to another.
- Nothing for remote hosts yet; that starts in release 3.

## Open questions

Each has a recommendation, which approval accepts unless you say otherwise.

1. **Is the choice in O8 remembered?** Recommended: only until the shell
   restarts. Remembering it means writing `shell.json`, and saving that file
   while the shell runs blanks the bar (nixarchy#847). The existing
   `showStopped` setting stays the permanent choice.
2. **Which sort orders?** Recommended: two. Today's (running, then failed, then
   waiting, then by name) and plain by name.
3. **Can a click change a switch or the VM kind?** Today it cannot, on purpose:
   clicking the kind row to look at it used to flip the whole form. Recommended:
   a click on the mark itself (the box, or the arrows) changes it, and a click
   anywhere else on the row still only selects.
4. **Are the captures retaken in this release?** Recommended: no, once after
   release 3, so they are not taken twice.
