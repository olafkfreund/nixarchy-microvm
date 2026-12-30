---
status: draft
issue: 72
author: olafkfreund
---

# Intent: the bugs from the December review

For #72.

## Problem

Codex, agy (agent-mcp reported no model for either) and Fable reviewed `main`
at d6cf20d, read-only. All 221 tests pass, so none of these is covered.
"Node" means reproduced in Node against `Model.js`; "read" means settled by
reading the code. Nothing was run live. Upstream is nixarchy at 66f92e15.

**The user gets something other than what they authorised.**

- **B1.** (read) A plain start of a `nixarchy-clone` VM forwards the SSH and
  GPG agents, and picking only SSH grants GPG too. Upstream turns both on for
  that template unless told otherwise, and the plugin never passes
  `--no-ssh-agent` or `--no-gpg-agent` (`Model.js:1614`, `:1618`).
  `docs/usage.md:283` says ordinary starts forward nothing.
- **B2.** (Node) A read-only permanent share is written without `readOnly`
  (`Model.js:1297`). A nixarchy module from before a2f814d7 (2026-12-01) has no
  such option and mounts it writable, with no warning.
- **B3.** (read) An open edit replaces the whole line, even if the other
  surface or a hand edit changed it since (`Model.js:1781`).
- **B4.** (read) If reading the pending changes fails, the console can be
  offered on an SSH port that is not applied yet (`MicrovmState.qml:943`,
  `Model.js:1828`).
- **B5.** (read) With the help sheet opened by mouse over a review, Enter
  still writes the VM behind it (`MicrovmView.qml:694`, `:819`).

**The form accepts what the rebuild or the writer refuses.**

- **B6.** (Node) Share tags such as `build.out` or `work0`, and guest paths
  with `+` (`Model.js:1071`, `:1113`).
- **B7.** (Node) A host profile as a permanent VM's template. A profile with
  capitals or `_` in its name is dropped even for disposable VMs
  (`Model.js:1213`, `:199`).
- **B8.** (Node) Permanent names that are Nix keywords, such as `if`
  (`Model.js:930`).
- **B9.** (upstream source) Exactly 2048 MiB of memory: QEMU hangs at that
  size on the `microvm` machine type (microvm.nix#171, open), which is the
  x86_64 default in the revision nixarchy pins. Not reproduced here.

**The list or the keys mislead.**

- **B10.** (read) The bar's pending dot stays after an apply until a surface
  is opened (`MicrovmState.qml:287`, `:1043`).
- **B11.** (read) After clearing the filter, row 0 is highlighted but its keys
  do nothing until the cursor moves (`MicrovmView.qml:736`).
- **B12.** (read) Clicking into a text field skips `moveFieldTo`, so Enter can
  pick from an old list instead of submitting (`CreateForm.qml:514`).
- **B13.** (read) `X` during the first step of a permanent create can let the
  second step run (`MicrovmState.qml:641`).
- **B14.** (read) Opening straight into the form lands on the list when the
  startup checks have not finished (`Menu.qml:75`).
- **B15.** (read) After any build ends, "finished · o shows the log" hides the
  row hints until the next one (`MicrovmView.qml:1303`), and the list's key
  legend also shows in the form and the review (`:1361`).
- **B16.** (Node) A VM named `constructor` is always "pending" (`Model.js:512`),
  and names starting with `_` or over 64 characters are not listed (`:195`).

**Small ones.** The refresh button does not re-read presets
(`MicrovmView.qml:702`). `sk-ecdsa` keys are refused (`Model.js:1127`). The
preset limit applies only after every file is read (`Model.js:2397`).

**Reported, not confirmed.** Each is reproduced first, and fixed only if real:

- **U1.** A permanent VM with autostart off shows "not built yet", with no way
  to start it, once its unit is unloaded (`Model.js:1542`).
- **U2.** The forced-stop question can reopen as "Busy" for about 3 s after a
  timeout (`MicrovmState.qml:604`).
- **U3.** Hover can move the cursor when the list re-sorts under a still
  pointer, so `x` or `s` hits another VM (`VmList.qml:209`, `:403`).

**Reported by agy, not confirmed, left out** unless seen live: the escape timer
running on into a build (`MicrovmState.qml:402`, hidden by the view), names
squeezed by the row buttons in a narrow popup (`VmList.qml:222`, not measured),
and an unguarded `release()` on shutdown (`Panel.qml:58`).

## Proposed outcome

- **O1.** A VM started from the plugin gets only the signing agents the user
  picked for that start, on every template and every start path.
- **O2.** A share shown as read-only is never mounted writable: an older
  nixarchy refuses the line instead.
- **O3.** An edit is refused, with a reason, if the VM's line changed after the
  form was opened.
- **O4.** The console is not offered on a port that may not be applied, and
  Enter never acts on something the help sheet covers.
- **O5.** B6, B7 and B8 are refused in the form with a message, valid host
  profiles are offered for disposable VMs, and 2048 MiB shows a warning.
- **O6.** B10 to B16 and the small ones no longer happen.
- **O7.** U1, U2 and U3 are each reproduced and fixed, or recorded as not real.
- **O8.** Every fix in `Model.js` has a Node test that failed before it.

## Affected users and systems

Everyone using the plugin. B1 affects `nixarchy-clone` VMs only.
B2 affects hosts with a nixarchy older than 2026-12-01.

## Constraints

- No new minimum nixarchy version.
- Lines the plugin already wrote stay readable and editable.
- Forced stop stays keyboard-only (#69).
- U1 needs a host that has a permanent VM; this one has none. No
  `nixarchy-apply` runs as part of a test unless the owner asks for it.
- No new features. Those are separate issues.

## Open questions

1. B1: forward nothing unless picked, or accept nixarchy's default for
   `nixarchy-clone` and correct the docs? Recommended: nothing unless picked,
   as the docs already promise. A clone that relied on the default will then
   need `f` to start with forwarding.
