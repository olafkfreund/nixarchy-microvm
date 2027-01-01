---
title: nixarchy.microvm
layout: home
---

NixOS MicroVMs for the [Omarchy](https://omarchy.org) shell on
[nixarchy](https://olafkfreund.github.io/nixarchy/). Both kinds of VM nixarchy
has, in one list on the bar and behind a key, and a new one is a form away.
New in 1.2: create, start, stop and delete disposable VMs on your other machines
too, from the same list.

<figure class="shot" id="tour">
  <video controls autoplay muted loop playsinline preload="metadata" aria-label="One-minute tour: finding a VM and opening its console, creating one, then creating and deleting one on the host workshop">
    <source src="img/showcase.mp4" type="video/mp4">
  </video>
  <figcaption>The plugin in one minute, without sound. Real screenshots, mostly one per key press, with the waiting cut.</figcaption>
</figure>

## Who it is for

You run nixarchy, and sometimes you want a machine that is not your machine: a
clean NixOS to try something in, a Python box with its own packages, a sandbox
for an agent that must not reach your files, or a small server that comes up
with the host and listens on a port. nixarchy already boots those in seconds,
sharing your `/nix/store`. This is for when you would rather glance at your bar
and press a key than remember two vocabularies.

## The problem

nixarchy has two kinds of MicroVM, and both live in a terminal:

```
nixarchy vm create dev --template python   # a disposable VM
nixarchy vm run dev                        # builds, then holds this terminal
nixarchy vm list                           # a table, and nothing else can read it

programs.nixarchy.services.microvm.machines.build = {   # a permanent VM,
  template = "shell"; memory = 4096; cores = 2;         # in your own flake,
  sshPort = 2222; shares = [ { source = "/home/me/src"; mountPoint = "/mnt/src"; } ];
};                                                      # then a rebuild
```

- **Nothing shows state.** Nothing on your desktop says whether a VM is
  running, or whether a permanent one failed to come up.
- **`run` holds a terminal.** The first run builds the VM, then attaches its
  console, in the foreground.
- **A permanent VM is an attrset you write by hand.** Template, memory, cores,
  port, shares, an SSH key inside a `modules` list. A mistake shows up at the
  rebuild.
- **Two kinds, two mental models.** Nothing puts them side by side or says
  which one you want.

## What it does

**One glyph in the bar** says how your VMs are. It is dim when nothing runs,
in the accent colour when something does, and red when a permanent VM's unit
has failed.

<figure class="shot">
  <video controls muted loop playsinline preload="metadata" aria-label="Recording of starting a disposable VM from the bar popup, its output in the panel">
    <source src="img/rec-start.webm" type="video/webm">
    <source src="img/rec-start.mp4" type="video/mp4">
  </video>
  <figcaption>A VM started from the bar with <kbd>s</kbd>. The panel follows the command, and the VM ends up running in the background, ready for its console.</figcaption>
</figure>

**One list** shows every VM, running first, each with a badge for its kind, its
template and its state: *stopped*, *not built yet*, *pending apply*, or
*failed*.

<figure class="shot">
  <img src="img/popup.png" alt="The bar popup listing two disposable VMs, one of them running and highlighted, with its keys under the list" loading="lazy">
  <figcaption>The popup under the glyph: one VM running, one stopped. The buttons on each row are what applies to it, and the line under the list names the keys for the row you are on.</figcaption>
</figure>

**Mouse or keys.** Every step has a button: a new VM, each step of the form, the
review, the log. The line under the list names the keys for the highlighted VM, so
you can pick them up as you go. <kbd>z</kbd> hides stopped VMs and <kbd>n</kbd>
sorts by name. <kbd>Shift</kbd>+<kbd>Y</kbd> copies the SSH command of a running
permanent VM that has a port and a key.

**One change at a time.** While a VM starts, stops, or is created or deleted,
every other change is refused, from the popup and the menu alike. Deleting
asks first, and <kbd>enter</kbd> alone answers Cancel.

<div class="shot-pair">
<figure class="shot">
  <img src="img/busy.png" alt="A start refused with the message: Busy, stopping demo-python, wait for it to finish" loading="lazy">
  <figcaption>A start while another VM is stopping is refused, and says which job is running. The change buttons dim; log and copy stay live.</figcaption>
</figure>
<figure class="shot">
  <img src="img/delete-confirm.png" alt="The delete dialog naming the VM's state directory, with Cancel focused" loading="lazy">
  <figcaption>Delete names exactly what it removes, and Cancel has the focus.</figcaption>
</figure>
</div>

**The console is a key away.** <kbd>enter</kbd> on a running VM opens its
console in a terminal. <kbd>Ctrl</kbd>+<kbd>]</kbd> leaves it, and the VM
keeps running.

<figure class="shot">
  <img src="img/console.png" alt="A terminal attached to the demo-shell VM's console, showing NixOS 27.05, one core and 456 MiB of memory" loading="lazy">
  <figcaption>Inside the guest: a NixOS shell that booted from the host's own <code>/nix/store</code>.</figcaption>
</figure>

**A form for either kind.** Flip the kind with <kbd>space</kbd>. A disposable
VM is a name, a template, and a **Start it now** switch (on by default). A
permanent one adds autostart, memory and cores, with an **SSH and shares**
switch for the SSH port, an SSH key picked from `~/.ssh`, and shares, which are
read-only unless you add `:rw`. A mistake
is flagged under the field before anything is written.

<figure class="shot">
  <video controls muted loop playsinline preload="none" poster="img/popup.png" aria-label="Recording of creating a disposable VM from the bar popup: a name, a template found by typing two letters, and its start in the panel">
    <source src="img/rec-create.webm" type="video/webm">
    <source src="img/rec-create.mp4" type="video/mp4">
  </video>
  <figcaption>A disposable VM from the keyboard: <kbd>c</kbd>, a name, two letters of a template, <kbd>↓</kbd> and <kbd>enter</kbd> to pick it, and it is created and started.</figcaption>
</figure>

<div class="shot-pair">
<figure class="shot">
  <img src="img/form-permanent.png" alt="The create form with the kind set to permanent" loading="lazy">
  <figcaption>The permanent half of the form. <kbd>tab</kbd> moves between fields; <kbd>↓</kbd> on the template or the key opens a list; the buttons do the same with the mouse.</figcaption>
</figure>
<figure class="shot">
  <img src="img/review.png" alt="The review screen showing the exact apps.nix line" loading="lazy">
  <figcaption>Before a permanent VM is written you see its exact line, the two commands that write it, and a reminder that applying rebuilds the whole system.</figcaption>
</figure>
</div>

<figure class="shot">
  <video controls muted loop playsinline preload="none" poster="img/form-permanent.png" aria-label="Recording of creating a permanent VM from the menu, through the review, to a pending-apply row">
    <source src="img/rec-permanent.webm" type="video/webm">
    <source src="img/rec-permanent.mp4" type="video/mp4">
  </video>
  <figcaption>The whole path: <kbd>space</kbd> flips the kind, the fields are filled in, <kbd>enter</kbd> shows the review, and <kbd>enter</kbd> again writes the line. The VM is <em>pending apply</em> until you run <kbd>a</kbd>.</figcaption>
</figure>

**Your signing agents stay yours.** A disposable VM gets your SSH or GPG agent
only when you pick it with <kbd>f</kbd>, and only for that start.

**Another one like it.** <kbd>d</kbd> opens the form with an existing VM's
settings filled in. Its disk, secrets and signing agents are not copied.

<figure class="shot">
  <img src="img/duplicate.png" alt="The create form titled New VM, like demo-python, with the name demo-python-2 and the python template filled in" loading="lazy">
  <figcaption>A second VM like <code>demo-python</code>: the name is suggested, everything can still be changed.</figcaption>
</figure>

**Describe it instead.** With `claude` as your default agent, <kbd>i</kbd>
opens the form on a sentence. The agent proposes the kind, the name, the template and the
numbers; the form validates them as if you had typed them, and you confirm.

The call runs with no tools, so it can't read your files or run anything, and a
permanent VM still waits at the review.

**There are two ways in.** Click the glyph for the popup, or press
<kbd>Super</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd> (or pick **MicroVMs** in the
Omarchy menu) for a larger card, centred near the top, that holds the keyboard
until you are done.

<figure class="shot">
  <img src="img/menu.png" alt="The menu" loading="lazy">
  <figcaption>The menu: the same list, form and log, drawn larger. Here, a running VM and a stopped one next to a permanent VM written moments ago and waiting for <kbd>a</kbd> to apply it.</figcaption>
</figure>

### Your other machines

Press <kbd>h</kbd>, turn on a host from your `~/.ssh/config` with
<kbd>space</kbd>, and press <kbd>enter</kbd>: the same list shows that machine's
VMs. Open a console there, follow a log, and create, start, stop, restart or
delete its disposable VMs with the keys you already know. Every question names
the host. **Permanent VMs there are only looked at.**

<div class="shot-pair">
<figure class="shot">
  <img src="img/hosts.png" alt="The host list: this machine shown, attic off, workshop on" loading="lazy">
  <figcaption>Only a host that is on, and that you picked, is contacted, and the list is read only while the panel is open.</figcaption>
</figure>
<figure class="shot">
  <img src="img/remote.png" alt="The list titled MicroVMs on workshop, with demo-build and demo-cache running and demo-web stopped" loading="lazy">
  <figcaption>The title names the host. Its disposable VMs can be started, stopped, restarted and deleted; <em>demo-cache</em> was just created there.</figcaption>
</figure>
</div>

It uses your own `ssh`, never forwards your agent, and insists on a host key you
already saved. [Host keys](usage/#host-keys) in the manual shows how.

## How it works

- **Two readers, one list.** Disposable VMs come from `nixarchy vm list`;
  permanent ones from `systemctl` and from the lines in
  `~/.config/nixarchy/apps.nix`. A line the plugin wrote is *managed*; a line
  you edited by hand, or a machine declared elsewhere in your flake, is shown
  but never rewritten.
- **A permanent VM is one line, written by nixarchy's own writers.** The
  plugin never touches a unit file, `/var/lib/microvms` or your flake. It
  hands one line to nixarchy.pkg's `opt set`, which parse-checks the file and
  reverts on failure. Applying is your own `nixarchy-apply`, opened in a
  terminal so you see every prompt and everything it rebuilds.
- **It checks your nixarchy at startup.** The plugin needs a `nixarchy vm` with
  `list --json`, `run --detach`, `console` and `set-template` (nixarchy#762)
  and, when nixarchy.pkg is installed, `opt replace` (nixarchy-pkg#19). Until
  both probes finish it says `"checking nixarchy…"`, and on an older install it
  shows one message naming what to update.
- **One change at a time.** The bar and the menu share one state. While a
  start, stop, delete, create or edit runs (including create-and-start and
  stop-and-delete from start to finish), anything else that would change a VM
  is refused, and the refusal says why.

## Why it is built this way

- **Allowlists before Nix.** Every value that reaches the apps.nix line comes
  from a validator: a template from the catalogue, bounded integers, paths
  from a character set with no `"`, `\` or `${`, an SSH key kept to its type
  and blob, share tags that never collide with the guest's own. The grammar
  is fixed, and the plugin reads back only what it writes.
- **The agent proposes, the form decides.** AI assist is one non-interactive
  `claude` call with every tool switched off and a strict JSON schema. Its
  reply is converted per field, validated as if typed, and shown with its
  reasoning. Nothing in it is executed; a prompt asking it to read a file or
  run a command yields at most a filled form.
- **Nothing irreversible happens by accident.** <kbd>x</kbd> asks first, with
  **Cancel** selected, and says what it will and will not remove: a permanent
  VM's state directory is never deleted by this plugin.
- **Keyboard first.** Omarchy is a keyboard desktop. Every action has a key,
  and a key that does not apply to a row is absent rather than broken. Press
  <kbd>?</kbd> for all of them.
- **No daemon, no wrapper.** It runs `nixarchy-vm` and `systemctl` from your
  `PATH`, as you. A closed surface starts nothing new: a job you started runs
  to its end, and a slow check keeps the glyph honest.

## A tour

1. Press <kbd>Super</kbd>+<kbd>Alt</kbd>+<kbd>V</kbd>. The list opens with
   your VMs, running first.
2. <kbd>c</kbd>, a name, a template, <kbd>enter</kbd>: a disposable VM is
   created and starts with its build in the panel. <kbd>enter</kbd> opens its
   console, <kbd>s</kbd> stops or starts it, and <kbd>x</kbd> stops and deletes
   it.
3. <kbd>c</kbd>, <kbd>shift</kbd>+<kbd>tab</kbd> to Kind and <kbd>space</kbd>,
   the fields, <kbd>enter</kbd>: the review shows the line. <kbd>enter</kbd>
   again writes it and offers to apply now (or <kbd>a</kbd> later opens
   `nixarchy-apply`).
4. <kbd>i</kbd>, a sentence, <kbd>enter</kbd>: the agent fills the form.
5. <kbd>d</kbd> on a VM: the form again, filled in like that one.
6. <kbd>h</kbd>, a host, <kbd>space</kbd>, <kbd>enter</kbd>: the VMs on another
   machine. <kbd>h</kbd>, <kbd>enter</kbd> on *This machine* brings you back.
7. <kbd>?</kbd> lists every key. <kbd>esc</kbd> closes.

## Set it up

On NixOS with nixarchy, add the flake, install the plugin, and let its Home
Manager module write the key bind:

```nix
inputs.nixarchy-microvm = {
  url = "github:olafkfreund/nixarchy-microvm";
  inputs.nixpkgs.follows = "nixpkgs";
};

# NixOS
programs.nixarchy.plugins."nixarchy.microvm".src =
  inputs.nixarchy-microvm.packages.${pkgs.stdenv.hostPlatform.system}.default;

# Home Manager
imports = [ inputs.nixarchy-microvm.homeManagerModules.default ];
programs.nixarchy-microvm.keybinding = "SUPER + ALT + V";   # the default; null writes no bind
```

Then one line in `~/.config/hypr/bindings.lua`, so the bind loads:

```lua
pcall(require, "hypr.microvm-binds")
```

Rebuild, then enable it once:

```
omarchy plugin enable nixarchy.microvm
```

Without Nix: `omarchy plugin add https://github.com/olafkfreund/nixarchy-microvm`,
the same `enable`, and copy `microvm-binds.lua` from the plugin folder into
`~/.config/hypr/` before adding the `pcall` line.

**Permanent VMs** need the [nixarchy.pkg](https://github.com/olafkfreund/nixarchy-pkg)
plugin, whose writers put the line into `apps.nix`. **AI assist** needs
`omarchy default agent claude`.

**[Read the manual](usage/)** for the Omarchy menu row, settings,
troubleshooting and removal. The source is at
[github.com/olafkfreund/nixarchy-microvm](https://github.com/olafkfreund/nixarchy-microvm).

---

*Every image on this page is the real plugin, driven with its keys on a stock
nixarchy desktop that was itself a throwaway VM. The `demo-*` VMs ran inside it,
and `workshop` is a second user there behind its own ssh server. Waiting is cut
from the recordings.*
