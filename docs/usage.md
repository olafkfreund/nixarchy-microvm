---
layout: manual
title: The manual
permalink: /usage/
---

# Using nixarchy.microvm

A walkthrough, from installing the plugin to fixing the usual problems. The
reference tables (every key, every setting, IPC) are in the
[README](https://github.com/olafkfreund/nixarchy-microvm/blob/main/README.md).

## What it is

nixarchy can run NixOS inside small virtual machines, sharing the host's own
`/nix/store` so there is nothing to download or install. There are two kinds:

- a **disposable** VM is made with `nixarchy vm create`, lives under
  `~/.local/state/nixarchy/microvm/<name>/`, and needs no root and no rebuild;
- a **permanent** VM is declared in your configuration as
  `programs.nixarchy.services.microvm.machines.<name>`, boots with the host
  under systemd, and can forward an SSH port.

This plugin puts both on the Omarchy bar and behind a key. It lists them, and
lets you start, stop, create, edit and delete them without remembering the
vocabulary of either. Two things stay in a terminal by design: a VM's console,
and `nixarchy-apply`, which rebuilds your system.

## Requirements

- **`nixarchy-vm`** on your `PATH`, with `list --json`, `run --detach`,
  `console` and `set-template` (nixarchy#762, shipped 2026-09-19): it comes
  with nixarchy.
- **`systemctl`** and **`journalctl`** for permanent VMs.
- **`timeout`**, **`find`** and **`cat`**, to read presets.
- **`omarchy-launch-tui`**, **`omarchy-launch-floating-terminal-with-presentation`**
  and **`wl-copy`**: Omarchy ships all three.
- **`ssh`**, only for VMs on another host; that host needs nixarchy too.
- **`notify-send`** for notifications and **`hyprctl`** to focus a console
  that is already open.
- **nixarchy.pkg**, with `opt replace` (nixarchy-pkg#19, shipped 2026-09-19),
  for permanent VMs. This plugin writes their lines through that plugin's
  writers, so it must be installed at
  `~/.config/omarchy/plugins/nixarchy.pkg`. Without it, the permanent half of
  the create form says so and the keys that need it stay hidden.
- **`claude`** as your default agent, for AI assist
  (`omarchy default agent claude`). Any other agent hides the feature with a
  note; codex is a follow-up.

A command that is missing fails silently inside the shell, so check these first
when nothing happens.

## Install on NixOS (nixarchy)

Add the flake as an input and hand its package to nixarchy:

```nix
inputs.nixarchy-microvm = {
  url = "github:olafkfreund/nixarchy-microvm";
  inputs.nixpkgs.follows = "nixpkgs";
};

programs.nixarchy.plugins."nixarchy.microvm".src =
  inputs.nixarchy-microvm.packages.${pkgs.stdenv.hostPlatform.system}.default;
```

Rebuild, then enable it once: `omarchy plugin enable nixarchy.microvm`. The
glyph lands on the right side of the bar.

nixarchy will not replace a real directory at
`~/.config/omarchy/plugins/nixarchy.microvm`. If you installed it by hand
before, remove that directory first.

## Install without Nix

```bash
omarchy plugin add https://github.com/olafkfreund/nixarchy-microvm
omarchy plugin enable nixarchy.microvm
```

## The bar popup

Click the glyph, or run `omarchy shell nixarchy.microvm.bar open`.

The glyph is:
- accent-coloured while a VM runs;
- dim when none do;
- red when a permanent VM's unit has failed.

Middle-click refreshes.

The popup lists your VMs, running ones first. Each row shows:
- a state dot: filled when running, hollow when stopped, red when failed;
- the name and a badge saying *disposable* or *permanent*;
- the template, where the VM comes from when that matters (*declared in
  your flake*, or *apps.nix, edited by hand*), and a permanent VM's SSH port;
- the state: *stopped*, *not built yet*, *pending apply*, *removed, pending
  apply*. With nixarchy.pkg installed, a permanent VM that is applied but not
  loaded by systemd says *stopped*, and `s` starts it.

A disposable VM whose name does not start with a letter was made by an older
nixarchy. It is listed, but the row only offers `y` (copy the name). In a
terminal, `nixarchy vm stop -- <name>` stops it and keeps its files, and
`nixarchy vm rm -- <name>` removes it. Nothing else accepts the name.

Buttons on the right of each row do the same as the keys. A key that does not
apply to a row is not there, and the line above the footer says why, for
example "enter: set an SSH port and key to get a console".

Under the list, the footer shows:
- the keys that work on the highlighted VM;
- how many VMs there are, how many run, and how many are hidden;
- the general keys, as buttons: create, sort, close and so on.

The plus button at the top opens the create form.

### Size and text

Both surfaces size themselves from the screen they open on and from your
desktop text size, so a wider monitor gets a wider card and a longer list, and
`omarchy-display-text-size` moves everything together. The menu is not
magnified: its text is laid out at the size it is drawn, so it stays as sharp
as the rest of the desktop. If you want it bigger, raise the desktop text size
rather than looking for a setting here.

## The menu

The menu has the same list, form and log, on a bigger card. It opens centred
near the top of the focused screen, without dimming it, over whatever you were
working in. It holds the keyboard until you close it with Esc, or with a click
outside the card on the same screen:

```bash
omarchy-shell shell toggle nixarchy.microvm '{}'
omarchy-shell shell toggle nixarchy.microvm '{"create":true}'   # straight into the form
```

### Add it to the Omarchy menu

Paste the row in [`share/omarchy-menu.jsonc`](https://github.com/olafkfreund/nixarchy-microvm/blob/main/share/omarchy-menu.jsonc) into
`~/.config/omarchy/extensions/omarchy-menu.jsonc`. After that, searching for
vm, sandbox or microvm in the Omarchy menu (Super+Alt+Space) finds it.

### Give it a key

The plugin ships its key in `microvm-binds.lua`: `SUPER + ALT + V`, free in
Omarchy's defaults. It has to sit in `~/.config/hypr/`:

- with Nix, the flake's Home Manager module writes it
  (`imports = [ inputs.nixarchy-microvm.homeManagerModules.default ];`, and
  `programs.nixarchy-microvm.keybinding` to pick another chord, or `null`);
- without Nix, copy it from the plugin folder:
  `cp ~/.config/omarchy/plugins/nixarchy.microvm/microvm-binds.lua ~/.config/hypr/`.

Then add one line to `~/.config/hypr/bindings.lua`:

```lua
pcall(require, "hypr.microvm-binds")
```

Super+K, Omarchy's key bindings menu, then lists it as "MicroVMs". To see what
your own configuration has on that chord: `hyprctl binds -j | jq '.[] | select(.key=="V")'`.

### Bar and menu are one thing

Both surfaces show the same state. A build started in the menu shows up in the
popup's log, and while anything changes, a start or delete from the other
surface is refused. Closing a surface never stops a job.

The list refreshes every few seconds and sorts running machines first, so rows
move on their own. The cursor is tied to the machine you selected rather than
to a position in the list: start the VM you are on and the highlight travels
with it as it jumps to the top, so pressing `s` again stops that same machine
and not whatever slid into its place. If the selected machine leaves the list —
you deleted it, or the filter no longer matches it — the cursor stays at that
position and takes whichever row moves up.

Press `/` to focus the filter box, then type `/agent` to show only agent-owned
disposable VMs. Both the list and the overview show `Agent · <owner>` when
nixarchy reports an owner. Older CLIs that omit owner metadata still list those
VMs without the label. The owner label and filter are for inventory only.

When the host CLI advertises `stop-agents`, press Shift+S with the filter box
unfocused in either the list or the overview. The question defaults to
**Cancel**. If you confirm, the host selects every agent-owned disposable VM
running at that moment, regardless of the filter. The plugin shows any
reported failure and refreshes the shared list.

## The overview

Press `v` in the list (with the filter not focused) to switch between the list
and the overview, or turn on **Open on the overview** (`overviewByDefault`, off
by default) so the panel opens there. Both views show the same VMs, and the
same cursor, mouse, action buttons and keys work in both.

Each card shows:
- the name, and the *disposable* or *permanent* badge;
- the template, and where the VM comes from when that matters;
- the status when the VM is not running cleanly (*stopped*, *not built yet*,
  *pending apply*, *removed, pending apply*, or the verb in progress);
- for a running VM: `up <uptime> · <memory>` in binary units (`MiB` / `GiB`),
  its configured size, and a CPU sparkline with `cpu <n>%`, where `100%` is one
  core;
- `configured <memory> · <cores> cores` when the VM's size is known. A
  non-running VM with an unapplied change adds `(pending)`; a running VM with a
  pending edit hides the configured line until you apply, because the new size
  is not what is running;
- for a disposable VM that has run, `last start <s> · prebuilt` or `· flake`:
  how long its last `nixarchy vm run` took to build and start. `prebuilt`
  means the runner came from the system (`programs.nixarchy.vm.prebuild`);
  `flake` means it was evaluated from nixarchy's flake, which takes several
  seconds. The list shows the same text under a VM only when it came from
  `flake`, so slow starts stand out. Hosts before nixarchy#2088 report no
  timing, and nothing is shown.

The header shows `host <used> used · VMs <share> · <n> running`, with `· <n>
pending` and `· <n> failed` when there are any.

What the markers mean:
- `—`: a reading is not available yet (for example, a command failed or was
  refused, or no running VM could be read). The CPU percentage is a
  difference between two readings, so it appears from the second poll; the
  sparkline needs two percentages, so it appears from the third. Nothing is ever
  shown as `0` when it is unknown, and a failed read clears its old numbers
  rather than leaving them frozen.
- `(partial)` after the VMs' memory total: some running VMs answered and at
  least one did not, so the sum covers only the readable ones.

Readings (`systemctl show` for running units and `/proc/meminfo` for the host)
are taken only while a surface is open on the overview. Closing the panel,
switching back to the list with `v`, or opening the form or the log stops them
and clears the readings.

## Everyday tasks

### A throwaway shell

1. Press `c` (or run the `create` IPC / menu payload). The form opens at
   **Name**, with **Kind** set to *disposable* and a free name filled in
   (`shell-1`, say). For the quickest route, press Enter now: `c`, then
   Enter, gives a running VM. Or type a name (letters, digits, `_` and `-`,
   starting with a letter); the suggestion follows the template until you
   type.
2. Tab to **Template**. Press ↓ to move into the list, which shows each
   template's note, and Enter to pick one; `shell` is the default.
3. **Start it now** is on by default (Space flips it off if you only want to
   create the VM stopped).
4. Press Enter. The VM is created and starts in the background under one lock,
   and the panel switches to the **log**, showing the create output followed by
   its first build (a minute or two, much less once cached). Esc goes back to
   the list without stopping anything, and `o` shows the log again. The row
   gets a filled dot once the VM runs.
5. Press Enter on the running row. Its console opens in a terminal, at the
   guest's prompt. Ctrl-] leaves the console, and the VM keeps running. There
   is one console per VM: Enter again focuses the open window instead of
   opening a second one. Enter on a *stopped* disposable VM starts it and
   opens the console once it runs.
6. `s` stops a running VM or starts a stopped one. `m` on a stopped one changes
   its template. `x` deletes it and its state directory, after asking (if it is
   running, `x` stops it first and then deletes it).

A disposable VM's stop is bounded on hosts with nixarchy#2121: `nixarchy vm
stop` resends the power-off every 10 seconds (one sent while the guest is still
booting is lost) and gives up after 60 seconds with an error that names the VM.
The error shows in the panel's log. When a disposable VM's stop fails or its
wait runs out, the plugin asks whether to force it: `nixarchy vm stop --force`
makes QEMU quit at once, with no guest shutdown, and unsaved data in the VM is
lost. The question opens by itself and Cancel is selected; press Right (or
Tab) to select **Force stop**, then Enter. `y`, a click or Enter on Cancel do
not force it, and `n` or Escape dismiss it. The plugin never forces a VM down
without that answer. A failed stop inside `r` or `x` offers only the forced
stop: afterwards, `s` starts it again and `x` deletes it. Giving up with `X` offers nothing.

### Another one like it

Press `d` on a VM, or its button. The create form opens with that VM's kind,
template and shares, and for a permanent VM its start at boot, memory, cores
and SSH key. The name is the next free one (`web` gives `web-2`), and a
permanent VM gets the next free SSH port. Change what you like, then create it
as usual. The disk, the secrets and the signing agents are not copied.

`d` is not offered where the settings cannot be read in full: a VM declared in
your flake, a line edited by hand, or a VM with shares on a nixarchy too old to
protect them.

### Hide, sort and copy the SSH command

- `z` shows running VMs only, and again all of them. The footer counts the
  hidden ones. It starts from the `showStopped` setting.
- `n` sorts by name, and again puts running VMs first.
- `Y` on a running permanent VM copies the `ssh` command that Enter runs, to
  paste in a terminal of your own. It names the key file, never its contents.

`z` and `n` apply to the popup and the menu alike and last until the shell
restarts.

### Restart and logs

`r` on a disposable VM stops it, waits for it to be gone, and runs it again,
streaming the build into the panel; `l` follows its log in a terminal. Both
work the same as on a permanent VM.

### VMs on another host

1. Make sure `ssh HOST` works in a terminal without asking for a password, and
   that HOST is a name in `~/.ssh/config` (files it includes count; patterns
   such as `web-*` and `Match` blocks do not).
2. Press `h`, move to the host and press `space` to turn it on.
3. Press `enter`. The title becomes *MicroVMs on HOST* and the list shows that
   machine's VMs. `h`, then `enter` on *This machine*, goes back; so does
   closing the panel.

`enter` on a VM opens its console and `l` its log, each in a terminal whose
title names the VM and the host. A permanent VM's console is an SSH login from
this machine through the host, so your private key stays here; the first time,
`ssh` shows the VM's own key and asks you to confirm it.

The overview has no live figures there.

One login serves the whole visit. It is closed when you leave the host or close
the panel, and lapses by itself within 15 seconds if the shell stops. A change
that is still running keeps it open until it ends. A failed login is never
repeated by itself; `u` tries again.

#### Changing VMs there

Disposable VMs can be created (`c`), started and stopped (`s`), restarted (`r`)
and deleted (`x`) as on this machine. Permanent VMs can only be looked at.

- Stop, restart and delete always ask, and the question names the VM and the
  host. If you switch host, or the VM changes, before you answer, nothing is sent.
- `c` offers that host's templates. The form has a name, a template and *Start it
  now*, and nothing else.
- No signing agent is ever forwarded to a VM started this way.
- One change runs at a time, over all your machines together. You may close the
  panel or look at another host meanwhile; the footer says where the change runs.
- No notification is sent when it ends. `o` shows the log of the last start.

**Lingering.** A disposable VM runs as a service of your user on that host.
Without lingering, that host ends your services when your last login there ends,
and the VM with them. So the panel starts nothing there until it is on. Run this
once on that host:

```bash
loginctl enable-linger
```

**If the connection is lost during a change**, the panel says that the result is
not known, and never sends the change again by itself. Press `u` and look at the
list: the command may have finished on that host, or may still be running. The same
goes for giving up with `X`, which ends the wait here, not the command there.

The hosts you turned on are in `~/.config/nixarchy/microvm/hosts`, one per
line. If you add anything else to that file, a comment for example, it is still
read but no longer rewritten from here.

#### Host keys

The plugin connects only to a host whose key is already saved, so that nobody
can pose as it. Usually one login in a terminal is enough:

1. On the host itself, run
   `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. It prints the key's
   fingerprint.
2. On this machine, run `ssh HOST`, compare the fingerprint it shows, and
   answer `yes`.

If the plugin still says the key is not saved, look in your SSH configuration
for `UserKnownHostsFile /dev/null`. With that line, ssh throws every key away
and step 2 never helps. Either take the line out for this host, or save the key
for the whole system, in `/etc/ssh/ssh_known_hosts`. ssh reads that list too,
unless your configuration sets `GlobalKnownHostsFile` to something else:

```nix
programs.ssh.knownHosts.HOST = {
  # the HostName from your SSH configuration; "[name]:2222" for another port;
  # if the host has a HostKeyAlias there, that alias instead
  hostNames = [ "host.example.org" ];
  # /etc/ssh/ssh_host_ed25519_key.pub, copied from the host itself
  publicKey = "ssh-ed25519 AAAA...";
};
```

Rebuild, then press `u` in the plugin.

*Its host key has changed* is a different message. Find out why first: the host
was reinstalled, or it is not the machine you think.

### Secrets

1. Select a disposable VM and press `t`.
2. Press Space or `←` `→` on **Source**, or click one, to pick 1Password, a
   file, or typed in a terminal, fill the name and the reference (an `op://` pointer or a file
   path), and press Enter.
3. For 1Password and a file, `nixarchy-vm` reads the value itself; for typed, a
   terminal opens and you type it there. The plugin never sees the value. The
   row then shows `🔑 NAME` (names only).
4. `C` on **Source** clears every secret of that VM.

### Signing-agent forwarding

On a stopped disposable VM, press `f` and choose the host SSH or GPG agent
for that launch. Both choices start unchecked. Select **Start** to grant
signing access while the VM is running. The row shows active forwarding
from the host. Use a trusted guest and stop it when the access is no longer
needed. Every other start, restarts included, forwards nothing. That includes a
`nixarchy-clone` VM, to which nixarchy itself forwards both agents by default:
press `f` if you relied on that. Older CLIs keep the ordinary start actions.

### From a preset

Presets are JSON files in `~/.config/nixarchy/microvm/presets/`; the
[README](https://github.com/olafkfreund/nixarchy-microvm/blob/main/README.md#presets)
has the format.

1. Press `c`. If there are presets, a **Start from a preset** row sits above
   **Name**, with `1 label   2 label` under it. It is the top row: press `↑`
   until the cursor is on it.
2. Press `1`-`9`. The form is filled from that preset, and the cursor goes to
   **Name**. A pick replaces everything you typed.
3. Type a name and press Enter, as for any VM.

With presets present, `p` then `1`-`9` creates from one at any time, from the
list; any other key after `p` cancels it. With no VMs at all, `1`-`9` on the empty list does the same in one key (not
while the filter box has focus). The keys follow file-name order. Presets are
read when a surface first opens and on `u`; a form opened straight from a
closed plugin (the `create` payload) shows them from the next open.

### Notifications

With no panel or menu open, a notification tells you that a disposable VM
started (with an **Open console** action), that a start failed, that a delete
gave up waiting for the VM to stop, or that a permanent unit failed. A restart
that times out does not notify. The text is a VM name and a fixed phrase, never
command output. Turn them off with the `notify` setting.

They ride the reads that already happen: the bar's slow poll, or an open
surface. With no bar placed and the menu closed, outside unit changes are not
watched, so a permanent unit that fails then is not reported. An operation
already running still notifies when it ends. The bar icon shows the running
count (`showCount`), `•` while a change waits for apply and `…` during a build.

### A permanent machine with SSH

1. Press `c`, Shift+Tab to **Kind**, and press Space to flip it to *permanent*.
2. Fill in the name (lower-case letters, digits and `-`, starting with a
   letter), the template, and the rest:
   - **Start at boot**: on by default.
   - **Memory** in MiB and **Cores**. Exactly 2048 MiB is allowed but warned
     about, because QEMU can hang at that size; use 2047 or 2049.
   - **SSH and shares**: off by default, so the form stays short. Press Space
     to open the three fields below (it also opens on its own whenever you edit
     a VM that uses them, the agent fills one, or Enter flags an error in one):
     - **SSH port on the host**: empty means console only. With a port, the
       guest runs sshd on it. Each permanent VM in `apps.nix` needs its own host
       port; reusing one says "Port N is already used by <name>". A machine
       declared elsewhere in your flake is not checked.
     - **SSH public key**: press ↓ to pick one of your `~/.ssh/*.pub`. The
       guest's `dev` user has no password, so a port without a key reaches a
       daemon nobody can log into; the form warns.
     - **Shares**: `host:guest[:rw]` entries, space-separated, such as
       `~/src:/mnt/src`. Shares are read-only with an overlay unless you add
       `:rw`, which lets the guest change those host files (the review warns).
       Some paths are refused: your home directory, `~/.ssh`, `~/.gnupg`,
       `~/.config/op`, `~/.password-store`, `/run/agenix`, `/etc/ssh`, `/root`
       on the host, and `/nix`, `/mnt/host`, `/proc`, `/sys`, `/dev`, `/run`
       and `/etc` in the guest. A disposable VM takes up to four, set when you
       create it.
       The guest path must be absolute, and two shares on the same VM cannot use the
       same guest path ("Two shares mount at <path>"). It cannot contain `+`. If
       the form says "this nixarchy cannot protect shares; update nixarchy", your
       nixarchy would let the guest write to a read-only share, so a permanent VM
       cannot have one until you update. Neither side may contain
       a `.` or `..` segment — write the path you mean in full rather than
       reaching through a parent. `~/` needs a plain absolute `HOME`; if yours
       contains anything unusual, spell the host path out instead.
3. Press Enter. The **review** shows the exact line that will go into
   `~/.config/nixarchy/apps.nix`, the two commands that write it (the
   `microvm` service row, then the line), and a reminder that applying
   rebuilds the whole system. Enter writes it; Esc goes back to the form.
4. Once it is written, the surface that submitted it asks: `Apply now?
   nixarchy-apply rebuilds the whole system from apps.nix, in a terminal.`
   (Cancel is the default; **Apply** or `y` runs the same `nixarchy-apply` as
   `a`). Until you apply, the row says *pending apply* and the footer offers
   `a`. After the rebuild, the unit exists: `s` starts and stops it, `r`
   restarts it, `l` follows its journal, and Enter opens `ssh -p <port>
   dev@localhost` in a terminal.

To add NixOS modules beyond the SSH key, edit the line in `apps.nix` by hand.
The plugin then shows the VM as *apps.nix, edited by hand* and stops
rewriting it; it can still be started, stopped and watched.

### Upgrading shares

Permanent shares written before nixarchy#2025 are now read-only. To get write
access back, press `m` on the VM and add `:rw` to the share; the review shows
`readOnly = false;` and the warning.

### Edit

`m` on a permanent VM opens the same form with its values filled in (and **SSH
and shares** already open if the VM has a port, a key or shares); Enter goes to
the review again, which says `opt replace`, rewrites the line in place, and
asks `Apply now?`. If the line changed after you opened the form, in the other
surface or by hand, nothing is written and the form says "<name> changed since
you opened this form: close it and edit again". While that change waits for apply, the VM's SSH console is
hidden with "apply the queued change first". The console also needs
nixarchy.pkg, which is what knows whether the port is applied. `m` on a stopped disposable VM
changes its template.

### Delete

`x` asks first, and **Cancel** is the default answer. Answer from the keyboard
with `y` or `enter` for yes, `n` or `esc` for no — the question takes the
keyboard wherever you were, including out of the filter box. For a stopped
disposable VM it deletes the VM and everything in its state directory. For a
running disposable VM it asks `Stop and delete <name>, and everything in
<dir>?` once, stops the VM, waits for a fresh list to confirm it stopped
(re-sending the stop once at 30 s, and giving up at 90 s with `<name> did not
stop within 90 s; nothing was deleted`), and then deletes it, holding the lock
throughout (even if you close the panel while it waits). For a permanent VM it
removes the line from `apps.nix`; the row stays as "removed, pending apply", and
the unit and `/var/lib/microvms/<name>` stay until you apply (a delete never
asks to apply now). This plugin never deletes that directory.

### Apply

`a` (or answering **Apply** after a permanent create or edit) opens
`nixarchy-apply` in a floating terminal. It copies `apps.nix`, `services.nix`
and `advanced.nix` into your flake and runs the rebuild, asking for your
password on the way. The plugin never runs it for you.

## AI assist

With `claude` as your default agent, pressing `i` opens the create form right on
the **Describe it** field. Type a sentence, such as "a python box with 4 GB and my ~/src
shared", and press Enter. The plugin runs `claude` once, non-interactively,
with every tool switched off and a strict JSON schema for the answer, and
fills the form from what comes back: the kind, the name, the template, and for
a permanent VM the memory, cores, port and shares (turning **SSH and shares**
on when it sets a port or shares). Its short reasoning appears
under the field, and the cursor goes to the name. Enter there creates the VM, so
it does nothing for the first moment.

What it cannot do:
- run anything, read your files, or reach the network: the call has no tools;
- pick your SSH key: that field is yours;
- skip the form: every value is validated as if you had typed it, you can
  change any of them, and you still confirm with Enter (and the review, for a
  permanent VM).

Esc while it is thinking cancels the call; it gives up on its own after 90 s.
Only one surface can ask at a time: while a call runs in the menu, starting one
in the popup (or the other way round) says "the other surface is asking the
agent", and closing the other surface leaves the running call alone. The **AI
assist** setting turns the field off.

## Settings

The bar widget's settings are `refreshIntervalSec`, `showStopped`,
`hideWhenEmpty`, `aiAssist`, `overviewByDefault`, `notify` and `showCount`. What each one does is in
the [README](https://github.com/olafkfreund/nixarchy-microvm/blob/main/README.md#settings). The menu reads the same settings.

## Troubleshooting

**"nixarchy-vm is not on PATH".** The plugin could not run `nixarchy vm`. It
comes with nixarchy; check `which nixarchy-vm` in a terminal.

**"VM list failed: …".** `nixarchy vm list` ran and exited with an error. The
last known rows stay on screen, and the header shows this message until a poll
succeeds again.

**A preset is skipped.** A dim line under the preset row (or the empty list)
names the file and the cause: `not valid JSON`, `unknown key "…"`, `wrong
type: <key>`, `too many shares (over 16)`, `too long: <key>`, or `too large
(over 16 KiB)`. Fix the file, leave the form with `esc`, press `u` on the
list to read them again, and open the form again.

**A remote host does not show.** The list says why:

| Message | What to do |
| --- | --- |
| Its host key is not saved on this machine | See [Host keys](#host-keys) |
| Its host key has changed | Find out why first: a reinstalled host, or not the machine you think |
| It refused the login | Run `ssh HOST` in a terminal; a key that needs a passphrase must be in your agent |
| Cannot reach it | Is it on, and is its address right? |
| It did not answer in time | The host is very slow or hangs |
| The connection was lost | The host or the network went away; the rows stay, marked out of date |
| nixarchy is not installed there | Install or update nixarchy on that host |
| The host's answer was not understood | A login script there prints something; keep it quiet for non-interactive shells |

`u` tries again after each.

**A remote VM cannot be started or changed.** The line at the bottom says why:

| Message | What to do |
| --- | --- |
| VMs on HOST stop when you log out | Run `loginctl enable-linger` on that host |
| could not check whether HOST keeps VMs running after logout | `busctl` failed there; try `busctl status` on that host |
| HOST cannot keep your signing agents out of a VM | Update nixarchy on that host |
| the list of HOST could not be read | Press `u`; if it stays, run `nixarchy vm list` on that host |
| Nothing was sent: another machine is on screen now | Go back to that host with `h` and ask again |
| … on HOST has changed; look again | The VM started, stopped or changed while the question was open |
| The connection was lost while … | See [Changing VMs there](#changing-vms-there) |

**Nothing happens on a key.** A command is missing (see Requirements), or the
key does not apply to that row: the line above the footer says why.

**"May be out of date: the last check of … failed".** The list shows what the
last good check found. The line goes away after the next one that works; press
`u` to check now. If it stays, run `nixarchy vm list` or
`systemctl list-units 'microvm@*'` in a terminal to see the error.

**A row says "pending apply" or "removed, pending apply".** Its line in
`apps.nix` was added, changed or removed, and the system has not been rebuilt
since. While a change waits, a permanent VM's console is hidden with "apply the
queued change first". Press `a`, or run `nixarchy-apply` yourself.

**"Failed to start microvm@…: Interactive authentication required" or
"Access denied".** systemd asked polkit and the prompt was refused, or no
polkit agent was running. To start and stop these units without a prompt,
add a rule such as:

```nix
security.polkit.extraConfig = ''
  polkit.addRule(function(action, subject) {
    if (action.id == "org.freedesktop.systemd1.manage-units" &&
        action.lookup("unit").indexOf("microvm@") == 0 &&
        subject.isInGroup("wheel")) {
      return polkit.Result.YES;
    }
  });
'';
```

**"checking nixarchy…", or "This plugin needs nixarchy…" / "This plugin needs
nixarchy-pkg…".** On startup the plugin checks `nixarchy-vm help` and, when
nixarchy.pkg is installed, `nixarchy-pkg opt replace`. Until both finish, every
action is absent and the hint line says `"checking nixarchy…"`. If either is
older than the 2026-09-19 releases
([`docs/upstream.md`](https://github.com/olafkfreund/nixarchy-microvm/blob/main/docs/upstream.md)),
the header and hint show one message (`This plugin needs nixarchy with nixarchy
vm run --detach, console and set-template (nixarchy#762); update nixarchy` or
`This plugin needs nixarchy-pkg opt replace (nixarchy-pkg#19); update
nixarchy.pkg`) and actions stay disabled until you update.

**"services.nix predates the microvm row" under Kind.** Your
`~/.config/nixarchy/services.nix` was created before nixarchy had the
`microvm` row, and nothing rewrites that file once it exists, so a permanent
VM can't be written yet. Copy the line ending in `#@ microvm` from
`/etc/nixarchy/services-template.nix` into your `services.nix`. The warning
clears as soon as you save. Once nixarchy adds a missing row itself
([nixarchy#843](https://github.com/olafkfreund/nixarchy/issues/843)), the
plugin detects that and stops warning.

**AI assist shows an error under the field.** The line is claude's own
message when it gave one, for example "Failed to authenticate: OAuth session
expired". An expired login is the usual cause: run `claude` in a terminal and
log in again. `claude -p hi` checks that it answers.

**The first run says it fell back to `main`.** `nixarchy vm` builds the VM
from the nixarchy commit your system was built from. If that commit is not on
GitHub (a dirty checkout, or one never pushed), it builds from `main` instead
and says so. The VM still works; its template may differ slightly.

**A permanent VM shows "apps.nix, edited by hand" and has no `m` or `x`.**
The line under its `#@opt` marker is not one this plugin wrote, so it will not
touch it. Edit or remove it in `apps.nix`.

**"declared in your flake".** The unit exists but there is no line for it in
`apps.nix`, so it was declared somewhere else. Start, stop and logs work; edit
it where it is declared.

**A field says it cannot contain a character.** Every field is checked before
anything is written. Paths use letters, digits and `_ . / -`, plus `+` on the
host side; a permanent name is lower-case letters, digits and `-`, and not a
word Nix reserves, such as `with`; shares are `host:guest` pairs.

**"Busy: run demo-python — press o to watch".** Only one change runs at a
time, across the popup and the menu, and multi-step jobs (create-and-start,
stop-and-delete) hold the lock from start to finish. The message names the job
holding the lock. `o` shows its log, and the key works again once the job
finishes.

**"<name> did not stop within 90 s; nothing was deleted".** Deleting a running
disposable VM stops it first and waits up to 90 s for a fresh list to show it
stopped (re-sending the stop at 30 s). If it is still running after 90 s (or if
you press `X` after a minute, which says `gave up waiting for <name>; nothing
was deleted`), the delete is skipped so the state directory of a running VM is
never removed.

**A change that will not finish.** While something runs, the footer reads
`working…` and names it. If it is still going after a minute, the footer adds
`— X gives up` and a button appears beside it. `X` asks the command to stop and
kills it three seconds later if it ignores that. The lock is released only once
the command is actually gone, never on a timer — so a write to `apps.nix` can
never be abandoned while it is still writing. A build you are watching in the
log is never offered `X`: it is slow, not stuck.

**A running build stopped.** Restarting or reloading the shell ends a stream
it was running. Start it again.

## Removal

```bash
omarchy plugin disable nixarchy.microvm
```

Then remove the `programs.nixarchy.plugins."nixarchy.microvm"` line and
rebuild. Without Nix, delete `~/.config/omarchy/plugins/nixarchy.microvm`
instead. Your VMs, and the lines in `apps.nix`, are not touched.
