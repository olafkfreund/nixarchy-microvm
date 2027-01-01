# nixarchy.microvm

NixOS MicroVMs for [Omarchy](https://omarchy.org/) on
[nixarchy](https://olafkfreund.github.io/nixarchy/), on the bar and on a key.
nixarchy has two kinds of VM, and this plugin puts both in one list:

- **disposable** VMs from `nixarchy vm`: created and destroyed freely, no
  root, no rebuild, state under `~/.local/state/nixarchy/microvm/<name>/`;
- **permanent** machines declared as
  `programs.nixarchy.services.microvm.machines.<name>`: they boot with the
  host under systemd, can forward an SSH port, and have fixed memory and
  cores.

From the keyboard you can start, stop, restart, open the console or the logs,
create, edit and delete them. A permanent VM is one line in
`~/.config/nixarchy/apps.nix`, written through nixarchy.pkg's writers after
you have reviewed it; applying it is your own `nixarchy-apply`, opened in a
terminal so you see everything it will rebuild. Optional AI assist fills the
create form from a sentence; it proposes values, and you confirm them.

The whole thing runs from the keyboard and follows your Omarchy theme. It comes
in two forms:

- **a bar widget**, whose popup opens under the glyph;
- **a menu** on a key or an Omarchy menu row, centred near the top of the screen.

Both share one state, so a job started in one is visible, and locked, in the
other.

[![The menu: a running and a stopped disposable VM and a permanent VM pending apply, in one list](docs/img/menu.png)](https://olafkfreund.github.io/nixarchy-microvm/)

[**Watch the one-minute tour**](https://olafkfreund.github.io/nixarchy-microvm/#tour).
The showcase, with real captures and recordings, is at
[olafkfreund.github.io/nixarchy-microvm](https://olafkfreund.github.io/nixarchy-microvm/).
The walkthrough, from install to troubleshooting, is
[`docs/usage.md`](docs/usage.md) (on the site: [the manual](https://olafkfreund.github.io/nixarchy-microvm/usage/)).

## What it does

- **Lists both kinds.** Disposable VMs come from `nixarchy vm list`, permanent
  ones from `systemctl` and from the lines in `apps.nix`. Running ones come
  first, a failed unit shows red, a line not yet applied says *pending apply*.
  Each row carries a kind badge and its template. Agent-owned disposable VMs
  show `Agent · <owner>` when nixarchy reports their owner.
- **Knows what it may touch.** A permanent VM's line is *managed* when this
  plugin wrote it and can read it back; a line you edited by hand, or a machine
  declared elsewhere in your flake, is shown but never rewritten.
- **Creates from a form.** Disposable: a name, a template and a **Start it
  now** switch (on by default, so Enter creates it and streams its build into
  the panel). Permanent: the template, autostart, memory and cores, with an
  **SSH and shares** switch for the SSH port, an SSH key picked from `~/.ssh`,
  and shares, `host:guest[:rw]` and read-only unless `:rw` (disposable VMs
  take them too, up to four; the field opens on its own whenever one is set or has an error). Bad
  input is flagged inline before anything runs, and a permanent VM shows you
  its exact line before it is written, then offers to apply it.
- **Requires a current nixarchy.** It checks `nixarchy vm` (`run --detach`,
  `console`, `set-template`, `list --json`) and, when nixarchy.pkg is
  installed, `opt replace` at startup (`"checking nixarchy…"`), and gives one
  message naming what to update if either is too old; see
  [`docs/upstream.md`](docs/upstream.md).
- **Tells you when it is out of sight.** With no panel or menu open, a desktop
  notification says a disposable VM started (with an *Open console* action), a
  start failed, a delete gave up waiting, or a permanent unit failed. Text is a
  VM name and a fixed phrase, never command output. The bar icon shows the
  running count, `•` while a change waits for apply, and `…` during a build.
- **Works on your other machines.** `h` lists the hosts in your
  `~/.ssh/config`; turn one on and pick it, and the same list shows its VMs,
  with their consoles and logs. Its disposable VMs can be created, started,
  stopped, restarted and deleted; permanent ones are only looked at. See
  [Remote hosts](#remote-hosts).
- **One change at a time.** While a start, stop, delete, create or edit runs,
  every other change is refused with a reason, from either surface, and
  create-and-start and stop-and-delete hold the lock from start to finish.

## Size and text

Both surfaces derive their card from the screen they open on and from the
desktop text size (`omarchy-display-text-size`), and the body fills whatever
the card leaves, so a long list or a long build log uses the height that is
actually there. The menu is drawn unscaled: no render transform, so its text is
as sharp as everything else.

## Keyboard

The same list is on the `?` sheet inside the panel (`Model.SHORTCUTS`). A key
that does not apply to the row under the cursor (its kind, its state, or a
feature this host does not have) is simply absent, and the footer says why.
The footer also lists the keys that work on the highlighted VM.

The mouse can create, edit, review, ask the agent, handle secrets and follow a
build: each has a button for every step, and so do the general keys in the
footer. The highlighted VM's keys are text there; its buttons are on its row.
Forcing a stuck VM down stays a keyboard answer on purpose.

### The list

The cursor follows the machine, not the position. Running VMs sort first, so
the list reorders under you as things start and stop — the highlight travels
with the VM you picked. Delete the one you are on and the cursor stays where it
was, on whichever row moves up into the slot.

| Key | Does |
| --- | --- |
| `j` `k` `↑` `↓` | Move the cursor down / up |
| `/` | Jump into the filter box. Type `/agent` there to show agent-owned disposable VMs |
| `k` `↑` | From the first row, step back up into the filter |
| `enter` `e` | Open the console in a terminal, or focus it if it is already open: one console per VM (permanent: SSH, needs a port and a key, not while a change waits for apply). On a stopped disposable VM, start it first and open the console when it is running |
| `s` | Start it or stop it |
| `Shift+S` | Confirm stopping every currently running agent-owned disposable VM, regardless of the filter (requires `stop-agents` support) |
| `f` | Choose signing-agent forwarding for one stopped disposable VM |
| `r` | Restart it (disposable: stop, wait, then run it again) |
| `l` | Follow its journal in a terminal (disposable: its log) |
| `m` | Edit it: the template, or every field of a permanent VM |
| `x` | Delete it (stops a running disposable VM first; a permanent VM's state directory is kept) |
| `d` | New VM with the same settings: the form opens filled in, under the next free name. Not its disk, its secrets or its signing agents |
| `y` | Copy its name |
| `Y` | Copy the SSH command of a running permanent VM, the one `enter` runs |
| `t` | Its secrets: import one, or clear them (disposable) |
| `c` | Create a new VM (opens at the name; a disposable VM's name is pre-filled, so `c` then `enter` gives a running VM) |
| `p` | Then `1`-`9`: create from that preset (any other key cancels; absent when there are no presets) |
| `1`-`9` | With no VMs: create from that preset |
| `i` | Describe a VM to the default agent (opens at the description) |
| `a` | Apply queued changes: nixarchy-apply in a terminal |
| `o` | Show the build log |
| `u` | Refresh now |
| `v` | Switch between the list and the overview |
| `z` | Show running VMs only, or all of them. Until the shell restarts, in both surfaces |
| `n` | Sort by name, or running first. Until the shell restarts, in both surfaces |
| `h` | Hosts: turn one on, and show its VMs or this machine's |
| `tab` `shift+tab` | Switch to the next / previous bar panel |
| `X` | Give up on a change that has been running over a minute |
| `?` | Show this list |
| `esc` | Leave the filter, then close the panel |

### A question

| Key | Does |
| --- | --- |
| `y` `enter` | Answer yes (the forced-stop question: select Force stop, then `enter`) |
| `n` `esc` | Answer no (the default) |

When a disposable VM's stop fails, the panel asks whether to force it: QEMU
quits at once, without a guest shutdown, and unsaved data in the VM is lost.
`y` and a click do not answer it: select Force stop with `→` or `tab`, then
press `enter`.

`s` on a stopped disposable VM starts it in the background, with its first
build streamed into the panel. Enter on a running one opens its console in a
terminal, and Ctrl-] leaves it running.

### The form

| Key | Does |
| --- | --- |
| `tab` `↓` / `shift+tab` `↑` | Next / previous field |
| `↓` on Template or SSH key | Into the list; `enter` picks, `esc` goes back |
| `space` | Flip a switch or the kind (or click its mark; a click on the label only selects it) |
| `1`-`9` | On the preset row: fill the form from that preset; replaces what you typed |
| `j` `k` | Move between fields; on a text field they type, so use `tab` |
| `enter` | Create, or review a permanent VM's line |
| `j` `k` `↑` `↓` | In the review: scroll the line |
| `enter` on Describe | Ask the agent; `esc` cancels the call. The cursor then goes to the name, and Enter does nothing for a moment so you can look first |
| `esc` | Cancel |

### Hosts

| Key | Does |
| --- | --- |
| `j` `k` `↑` `↓` | Move between hosts |
| `space` | Turn a host on or off (or click its box) |
| `enter` | Show that host's VMs (or click its name) |
| `esc` `h` | Back to the list |

### Secrets

| Key | Does |
| --- | --- |
| `space` `←` `→` | On Source: 1Password, a file, or typed in a terminal |
| `tab` | Next field |
| `enter` | Import it |
| `C` | On Source: clear every secret of this VM |
| `esc` | Back to the list |

### Signing agents

Press `f` on a stopped disposable VM, choose the SSH agent, the GPG agent or
both, then select **Start**. Use Space to toggle a focused choice and Esc to
cancel. The active row shows the lanes reported by the host CLI. Every other
start, restarts included, forwards nothing: the plugin turns both agents off by
name where nixarchy would forward them by default, as it does for a
`nixarchy-clone` VM. Use `f` if you relied on that.

### The log

| Key | Does |
| --- | --- |
| `j` `k` `↑` `↓` | Scroll (stops following) |
| `PageUp` `PgDn` | Scroll a screenful |
| `G` `end` | Jump to the end and follow |
| `esc` | Back to the list; the job keeps running |

## Remote hosts

`h` lists this machine and every host named in `~/.ssh/config`. All are off
until you turn one on; only a host that is on, and that you picked, is ever
contacted, and only while the panel or the menu is open. A change you already
confirmed still runs to its end if you close them. Opening either always starts on
this machine, and the bar icon counts this machine's VMs only.

- On a remote host you can read the list, open consoles, follow logs, copy
  names, and create, start, stop, restart and delete **disposable** VMs with the
  same keys as here. Stop, restart and delete ask first and name the host.
- Permanent VMs, templates of existing VMs, secrets, shares, agent forwarding,
  forced stop, presets, AI assist and apply stay on this machine; their keys say so.
- Starting a VM there needs lingering, or it would stop when the login ends. If it
  is off, the panel shows the command to run on that host.
- It uses your own `ssh` and its configuration, and never asks for anything:
  the login must work without a password prompt, and the host key must already
  be saved. [Host keys](docs/usage.md#host-keys) in the guide shows how, also
  when your SSH configuration throws keys away.
- Your SSH agent and ports are never forwarded to the host, whatever your
  configuration says.
- The host needs nixarchy, and `sh` or `bash` as your login shell there.

The hosts you turned on are kept in `~/.config/nixarchy/microvm/hosts`, one
name per line. More in [`docs/usage.md`](docs/usage.md#vms-on-another-host).

## Presets

A preset is a small JSON file that fills the create form for you. Put them in
`$XDG_CONFIG_HOME/nixarchy/microvm/presets/` (usually
`~/.config/nixarchy/microvm/presets/`), one per file, named `<label>.json`.
The file name is the label. A disposable VM:

```json
{"template": "python"}
```

A permanent one:

```json
{"kind": "permanent", "memory": 4096, "cores": 2, "sshPort": 2222,
 "shares": [{"source": "~/src", "mountPoint": "/mnt/src"}]}
```

- Allowed keys: `kind`, `template`, `memory`, `cores`, `sshPort`, `shares`,
  and `name` and `reasoning`, which are ignored. Any other key skips the file.
- A file over 16 KiB is skipped. At most 9 presets show; they sort by file
  name, so `10-box.json` pins a place among the digits.
- The form's **Start from a preset** row lists them. Press `1`-`9` on it to
  fill the form: the name stays empty, **Start it now** stays on, and what you
  typed before is replaced. With no VMs, `1`-`9` on the list does the same.
- Presets are read when a surface first opens and on `u`. A form opened
  straight from a closed plugin shows them from the next open.
- A skipped file is named in a dim line under the row, with the cause.

## Installation

Requirements, all on `PATH`:
- `nixarchy-vm` (nixarchy's `nixarchy vm`);
- `systemctl` and `journalctl`;
- `timeout`, `find` and `cat`, to read [presets](#presets);
- `omarchy-launch-tui`, `omarchy-launch-floating-terminal-with-presentation`
  and `wl-copy`, which Omarchy ships;
- `notify-send` for notifications and `hyprctl` to focus a console that is
  already open;
- for permanent VMs, the
  [nixarchy.pkg](https://github.com/olafkfreund/nixarchy-pkg) plugin, whose
  writers put the line into `apps.nix`;
- for AI assist, `claude` as the default agent (`omarchy default agent claude`).

### NixOS (nixarchy)

```nix
# flake.nix
inputs.nixarchy-microvm = {
  url = "github:olafkfreund/nixarchy-microvm";
  inputs.nixpkgs.follows = "nixpkgs";
};

# your Home Manager config
programs.nixarchy.plugins."nixarchy.microvm".src =
  inputs.nixarchy-microvm.packages.${pkgs.stdenv.hostPlatform.system}.default;
```

Rebuild, then enable it once: `omarchy plugin enable nixarchy.microvm`.

### Without Nix

```bash
omarchy plugin add https://github.com/olafkfreund/nixarchy-microvm
omarchy plugin enable nixarchy.microvm
```

### The menu and a key

```bash
omarchy-shell shell toggle nixarchy.microvm '{}'
omarchy-shell shell toggle nixarchy.microvm '{"create":true}'   # straight into the form
```

The plugin ships its key as `microvm-binds.lua` (`SUPER + ALT + V`, free in
Omarchy's defaults; `hyprctl binds -j | jq '.[] | select(.key=="V")'` shows
what yours has). It belongs in `~/.config/hypr/`:

- **With Nix**, import the flake's Home Manager module; it writes the file.
  Pick another chord, or `null` for none:

  ```nix
  imports = [ inputs.nixarchy-microvm.homeManagerModules.default ];
  programs.nixarchy-microvm.keybinding = "SUPER + ALT + V";   # the default
  ```

- **Without Nix**, copy it:
  `cp ~/.config/omarchy/plugins/nixarchy.microvm/microvm-binds.lua ~/.config/hypr/`

Then load it once from `~/.config/hypr/bindings.lua`:

```lua
pcall(require, "hypr.microvm-binds")
```

`pcall` keeps Hyprland's config loading if the file is ever gone. The bind
carries the description "MicroVMs", so Omarchy's key bindings menu (Super+K)
lists it.

For an Omarchy menu row, paste [`share/omarchy-menu.jsonc`](share/omarchy-menu.jsonc)
into `~/.config/omarchy/extensions/omarchy-menu.jsonc`.

## Settings

Set these in the bar widget's settings (Super+Alt+B), or inline on its entry in
`~/.config/omarchy/shell.json`. The menu reads the same entry.

| Key | Default | Meaning |
| --- | --- | --- |
| `refreshIntervalSec` | `30` | How often the bar glyph polls. An open panel polls every 3 s regardless. Nothing polls while every surface is closed and no bar shows the widget (except a stop-and-delete in progress, at most 90 s). |
| `showStopped` | `true` | Off lists only running VMs. |
| `hideWhenEmpty` | `false` | Hide the bar glyph while there are no VMs. |
| `aiAssist` | `true` | Off hides the describe field and the `i` key even when the default agent supports it. |
| `overviewByDefault` | `false` | Show VMs as cards with live memory, CPU, uptime and a disposable VM's last start time when the panel opens. `v` switches either way. |
| `notify` | `true` | Send a notification when a VM starts, a start fails, a delete gives up or a permanent unit fails, only while no panel or menu is open. |
| `showCount` | `true` | Show the running count beside the bar icon. Off hides only the number; `•` and `…` stay. |

## IPC

The bar widget answers on the target `nixarchy.microvm.bar`:

```bash
omarchy shell nixarchy.microvm.bar open|close|show|hide|toggle
omarchy shell nixarchy.microvm.bar refresh
omarchy shell nixarchy.microvm.bar create        # opens the popup on the form
omarchy shell nixarchy.microvm.bar status        # JSON: lock, features, agent, rows
```

The menu has the same `status` hook:
`omarchy-shell shell call nixarchy.microvm status ''`.

## Safety

- **Argv only.** Every command is an array built in `Model.js`; nothing goes
  through a shell. Names of existing VMs must look like what the CLI and
  systemd report; a new name is stricter still.
- **Allowlists before Nix.** A permanent VM's line is built from validated
  values only: a template from the catalogue, bounded integers, paths from a
  character set with no `"`, `\` or `${`, an SSH key kept to its type and
  base64 blob, unique share tags that never collide with the guest's own. The
  grammar is fixed, and the plugin reads back only what it writes.
- **Shares are read-only by default.** The guest sees a share through an
  overlay, so writes stay in the guest, and a permanent VM's line says
  `readOnly = true;` in so many words. On a nixarchy too old to protect shares
  the form refuses them for permanent VMs. `:rw` mounts the host directory
  writable: the guest can then change those files, and the review says so in
  the urgent colour. Only your own typing adds `:rw`; an agent reply or a preset
  cannot. The plugin refuses, for the host side, your home directory itself,
  `~/.ssh`, `~/.gnupg`, `~/.config/op`, `~/.password-store`, `/run/agenix`,
  `/etc/ssh`, `/root` and the VM state directory (and anything inside or
  containing them), and for the guest side `/nix`, `/mnt/host`, `/proc`, `/sys`,
  `/dev`, `/run` and `/etc`. The list is nixarchy's own, pinned by a test.
- **Secrets never pass through the plugin.** `t` runs `nixarchy-vm secret import`
  with a 1Password `op://` reference or a file path that nixarchy-vm reads
  itself, or opens a terminal where you type the value. The plugin
  sees names only (the list shows `🔑 GH_TOKEN`), never a value, and logs and
  errors carry none.
- **Declarative stays declarative.** The plugin never writes a unit file,
  `/var/lib/microvms` or your flake. It writes one line through nixarchy.pkg's
  writers, and applying is `nixarchy-apply` in a terminal you watch. It says
  there that apply rebuilds the whole system from `apps.nix`, `services.nix`
  and `advanced.nix`, not only that line.
- **The agent proposes, the form decides.** AI assist runs `claude` once,
  non-interactively, with `--restricted --strict-mcp-config --tools ""` and a
  strict JSON schema. Its reply is converted per field, dropped into the form,
  validated as if you had typed it, and shown with its reasoning. Nothing in it
  is executed. A prompt asking it to read a file or run a command yields at most
  a filled form.
- **Presets are data.** They are read-only files read by `find`, typed per
  field like the agent's reply, and never executed. They carry no SSH key, no
  name and no start-now.
- **systemd asks polkit.** Starting or stopping a permanent VM is plain
  `systemctl`; Omarchy's polkit agent draws the password prompt.

## Development

```bash
node tests/run.js                              # Model tests
nix flake check                                # everything flake.nix enforces; each block names itself
nix flake check --all-systems --no-build
nix build && omarchy plugin validate "$(readlink -f result)"
```

The rules for changing anything here are in [`AGENTS.md`](AGENTS.md). The design
for each change is in `intent/`, `spec/` and `plan/`. Upstream requirements are
recorded in [`docs/upstream.md`](docs/upstream.md).

## License

MIT.
