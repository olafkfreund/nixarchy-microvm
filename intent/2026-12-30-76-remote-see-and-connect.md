---
status: approved
issue: 76
author: olafkfreund
---

# Intent: remote hosts, see and connect

Release 3 of the December roadmap, after the bug fixes (#72) and the easier
panel (#74). Release 4 adds changes to remote disposable VMs, release 5 remote
configuration.

## Problem

The plugin only knows the machine it runs on. Someone with VMs on a second
nixarchy host has to open a terminal, log in, run `nixarchy vm list` and
`systemctl`, and remember the right command for each console and log. Nothing in
the panel says those VMs exist.

## Proposed outcome

- **O1.** The panel offers the host names found in `~/.ssh/config`, and the user
  turns each one on or off there. All are off at first.
- **O2.** No host is contacted unless it is turned on, is the one selected, and
  the popup or the menu is open.
- **O3.** One key and one button switch between this machine and the hosts that
  are on. One host is shown at a time, and the panel always names it.
- **O4.** For the selected host the list shows its disposable and permanent VMs
  with the same states as here.
- **O5.** The console of a running remote VM, and the logs of any remote VM,
  open in a terminal whose title names the host.
- **O6.** When a host cannot be shown, the panel says why and what to do: not
  reachable, login refused, host key unknown or changed, nixarchy missing, or
  nixarchy too old.
- **O7.** A slow or dead host never freezes the panel, and this machine's list
  keeps working.
- **O8.** A refresh does not log in again. One login serves the time the panel
  is open.
- **O9.** Nothing on a remote host can be changed from the panel. Start, stop,
  create, edit, delete, secrets and apply are not offered there.
- **O10.** With no host turned on, everything looks and works as it does today,
  except for the way in to the host list.

## Affected users and systems

- Users with more than one nixarchy machine.
- `Model.js` (reading the SSH configuration, building remote commands, naming
  failures), `MicrovmState.qml` (the selected host and its reads), the views,
  `README.md`, `docs/usage.md`, `AGENTS.md`.
- The other host: it needs SSH access and a nixarchy with `vm list --json`.
  Nothing is installed on it.

## Constraints

- The user's own SSH setup does the login. The plugin asks for no password,
  stores no key and never accepts an unknown host key.
- The signing agent is never forwarded to a remote host, whatever the SSH
  configuration says.
- SSH always runs a shell on the far side, so this is the first exception to
  "argv arrays only". The commands are a fixed list, each argument is quoted,
  and an argument that cannot be quoted safely is refused, not repaired.
  `AGENTS.md` gets a rule for it, and a test sends arguments through real shells.
- `ssh -G` is never run: it can execute commands from `Match exec` for hosts
  that are not turned on.
- What a remote host sends is untrusted: same parsing, length limits and
  plain-text drawing as local output.
- Remote login shells other than `sh` and `bash` are not supported yet.
- No secret crosses SSH.
- Host names stay on this machine: not in notifications, tests or captures.

## Open questions

Approved 2026-12-30 with the recommended answers to 1, 2 and 3. Question 4 is
still open and is needed only for the live check.

1. **Where is "turned on" kept?** Recommended: a small file of the plugin's own
   under `~/.config/nixarchy/`, so hosts can be picked in the panel. The plugin
   settings can only hold a typed text here, and saving them while the shell
   runs blanks the bar (nixarchy#847).
2. **What does the panel show when it opens?** Recommended: always this machine.
   Remembering the last host would contact it just by opening the panel.
3. **Does the number on the bar icon include remote VMs?** Recommended: no.
   Counting them would mean contacting hosts while the panel is closed.
4. **Which host is used for the live check?** Only the owner can choose. It is
   only read from, apart from one disposable test VM made there by hand if it
   has none running. Its name is not written into the repository.
