---
status: approved
issue: 72
intent: intent/2026-12-30-72-review-findings.md
---

# Spec: the bugs from the December review

Rules live in `Model.js` with a Node test; QML only wires them. Line numbers
are on `main` at d6cf20d. Upstream is nixarchy at 66f92e15.

## Design

### What the user authorised

- **B1, agents.** `upstreamFeatures` also reads the `[--no-ssh-agent]` and
  `[--no-gpg-agent]` flags from the `run` usage line. One function builds every
  `run --detach` argv, and it names each lane: `--ssh-agent` if picked,
  `--no-ssh-agent` if not. Start, restart, create-and-start and the picker all
  use it. The default-on behaviour and the `--no-` flags came in the same
  upstream commit (8c0895f1, 2026-12-22), so a nixarchy without the flags
  forwards nothing by default, and there they are left out.
- **B2, read-only shares.** The emitter writes `readOnly = true;` as it already
  writes `false`. The parser reads both today, and lines without it stay
  readable. On a nixarchy whose help has no `--share`, the form refuses any
  permanent share, read-only ones included, with "update nixarchy". If a module
  without the option is reached anyway, the rebuild fails instead of mounting
  the folder writable.
- **B3, edits.** `formFromRow` keeps the row's `line`. `submitArgvs` compares it
  with the current row and returns nothing unless the row is still `managed`
  and the line is identical. Message: "`<name>` changed since you opened this
  form: close it and edit again". Nothing typed is lost until the user closes.
- **B4, console port.** `actionsFor` offers a permanent VM's console only when
  the pending read is good: `pending.ok`, not stale and not syncing. Without
  nixarchy.pkg nobody can say whether the port is applied, so the console is not
  offered there and the hint says why (changed after the plan review, codex F3:
  the first version offered it, which O4 does not allow). A reply of `ok: false` keeps the last value and marks it
  stale. A changed `apps.nix` marks a sync as due even while closed, and
  closing no longer clears that mark.
- **B5, help sheet.** `focusTarget` returns `help` while the sheet is open, in
  every mode, below only a question. The sheet takes the keyboard: `j`, `k` and
  the arrows scroll, any other key closes it and is swallowed. Focus then goes
  back to whatever the mode needs.

### What the form accepts

- **B6.** Tags use `[A-Za-z0-9_-]`, and `work0` to `work3` join the names the
  emitter avoids. `+` is refused in guest paths for both kinds. The parser keeps
  its own, older list, so existing lines stay editable.
- **B7.** `parseTemplates` marks a row whose note is exactly `Host profile`, the
  only marker upstream prints, and gives those names upstream's grammar
  (`[A-Za-z][A-Za-z0-9_-]*`). `isTemplate` and `templatesMatching` take the
  kind and leave profiles out for permanent VMs. A VM made from such a profile
  shows its name, not `?`.
- **B8.** Nix's reserved words are refused as permanent names: `if then else
  assert with let in inherit rec`, the ones `nix-instantiate --parse` rejects.
- **B9.** Memory of exactly 2048 shows a warning, not an error: "QEMU can hang
  at exactly 2048 MiB; use 2047 or 2049".

### What the list and keys say

- **B10.** `readPending` also runs on the bar's slow poll, but only while a
  change is known to be pending. No new timer; the dot clears on the first poll
  after the apply.
- **B11.** The filter sets its text, then resolves the cursor to the first row
  through `resolveCursor`, so the highlight and the key always agree.
- **B12.** A text field that gains focus by mouse goes through `moveFieldTo`.
- **B13.** `abandon()` clears the queue and sets `abandoning` in both branches.
- **B14.** `openForm` before the checks finish remembers the request and opens
  the form when they pass. Closing the surface, or going anywhere else, drops
  it. If the checks fail, the usual message shows.
- **B15.** The footer line shows a row's hint before "finished"; a failed build
  still comes first. The key legend shows in list mode only.
- **B16.** Pending names go in a map with no prototype. Every VM nixarchy lists
  is shown, because upstream prints one row per state folder. A name that does
  not start with a letter gets only `y` (copy) and a hint naming
  `nixarchy vm rm -- <name>`, since current nixarchy accepts no other verb for
  it.

### Small ones

The refresh button does what `u` does. `sk-ecdsa-sha2-nistp256@openssh.com` is
accepted. Presets are read in two steps: names first, then the bodies of the
first 32 by name. A read that times out keeps the presets it had.

### The unconfirmed three

- **U1.** Settled as real: `list-units` prints only loaded units, and an
  instance nothing refers to is not loaded. When nixarchy.pkg's reply is good
  and does not call the machine `added`, its line has been applied, so the row
  is "stopped" instead of "not built yet", and `s` and `l` appear. This uses
  data already read; no new command. Without nixarchy.pkg nothing changes.
- **U2.** Reproduced first with a fake slow `nixarchy-vm`. If real, the offer
  waits for the process to exit.
- **U3.** Reproduced first by re-sorting under a still pointer. If real, hover
  moves the cursor only when the pointer itself has moved, through the shell's
  own `Ui/PointerMoveGate.qml`.

## Alternatives rejected

- **Accept nixarchy's forwarding default for clones:** the owner decided
  against it.
- **Require a newer nixarchy for B2:** the intent rules out a new minimum.
- **Merge a stale edit into the newer line:** it guesses what the user meant.
- **An expected-line check in nixarchy.pkg for B3:** closes the last moment
  between check and write, but needs an upstream change. Follow-up.
- **Hide the help button outside the list:** the form's keys are on that sheet.
- **Offer rename or migration for old names:** a feature, and upstream has none.

## Risks

- **B1:** a clone that relied on automatic forwarding stops getting it. The
  docs and the PR say so.
- **B2:** on a nixarchy with `--share` but without the protected-share module,
  a new share line fails the rebuild. That is the intended result.
- **B3:** if `apps.nix` changes in the instant before the write, the older
  behaviour remains.
- **B5, B12, B14:** focus changes. Node cannot prove who holds the keyboard, so
  these need the live check.
- **U1:** a machine that nixarchy.pkg calls applied but was never built shows
  `s`, and starting it fails with systemd's message.

## Verification

Node tests are written first and seen to fail. Live checks follow AGENTS.md, on
a stopped-and-swapped shell, with VMs `t1` and `t2`.

- O1: Node: every run path, with and without the flags in help, for no, one and
  both lanes. Live, only if `nixarchy-clone` is enabled here: a plain start
  lists no forwarding.
- O2: Node: emitted lines carry `readOnly = true`, old lines still parse,
  `parse(emit(f)) == f`, and shares are refused without `--share`.
- O3: Node: a changed, removed or hand-edited line gives no command. Live: the
  same `p1` line edited from both surfaces, with no apply.
- O4: Node: the console gate for failed, stale, syncing and good reads, and
  `focusTarget` with help open. Live: help opened by mouse over a review, then
  Enter; `apps.nix` is unchanged.
- O5: Node: each refused and accepted value from B6 to B9.
- O6: Node for B10, B15, B16, preset names and the key. Live for B11 to B14 and
  the refresh button. The pending dot clearing after a real apply is checked
  only if the owner asks for a rebuild.
- O7: U1 in Node with recorded `systemctl` and `pending` output, and live on a
  host with a permanent VM if the owner names one. U2 and U3 by the
  reproductions above, results written in the plan.
- O8: `node tests/run.js` before and after, and `nix flake check`.
