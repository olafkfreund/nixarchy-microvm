---
status: approved
issue: 76
intent: intent/2026-12-30-76-remote-see-and-connect.md
---

# Spec: remote hosts, see and connect

Rules live in `Model.js` with Node tests; QML draws them. "Measured" means tried
on 2026-12-30 with OpenSSH 10.6 against a throwaway server on this machine's
loopback address. No other host was contacted.

## Design

### D1. The hosts pane (O1, O3, O10)

`h`, or a new header button, opens a pane like the secrets one:

```
Hosts
  ● This machine                         shown
  ■ build-box                            on
  □ media                                off
enter show   space turn on or off   esc back
```

- `enter` or a click on a name shows that host. On a host that is off it does
  nothing but say "space turns it on first".
- `space` or a click on the box turns a host on or off. Turning off the host on
  screen goes back to this machine.
- The header then reads "MicroVMs on build-box", in the accent colour, in every
  mode. On this machine it reads as today.
- A name that is on but no longer in the SSH configuration is listed as "not in
  ~/.ssh/config" and can only be turned off.
- `h` is free in the list today. It keeps its meaning inside the forced-stop
  question, where it moves between the buttons.

### D2. Where the names come from (O1)

`Model.parseSshConfig(text)` returns names and includes.

- Each word on a `Host` line without `*`, `?` or `!`, made only of letters,
  digits, `.`, `_` and `-`, not starting with `-`, is a name. `Match` gives none.
- `Include` is followed one level: `~/`, absolute, or relative to `~/.ssh`, with
  wildcards in the last part only. Others are skipped.
- The files are read with `find`, as the presets are: 2 s, 64 KiB a file, 32
  files, 200 names. Only when the pane opens, never on a timer.
- Limit: a name only in a deeper include or a skipped one is not offered.

### D3. Where "on" is kept (O1)

`~/.config/nixarchy/microvm/hosts`, beside the presets: one name a line. The
plugin writes it when a host is turned on or off, and only then.

- A line that is not a valid name is ignored when read. If the file has one (a
  comment, say), or could not be read, the plugin refuses to write and says so,
  so a hand edit is never lost.
- If it cannot be written (Home Manager owns it, say), the pane says so and
  nothing changes.

### D4. Running a command there (O2, O8, O9)

`Model.remoteArgv(host, command, mode)` is the only way to build one.

- `command` is one of these, never free text:

| Read | Remote command |
| --- | --- |
| connect, and which nixarchy | `nixarchy-vm help` |
| disposable VMs | `nixarchy-vm list --json` |
| permanent units | `systemctl list-units microvm@* …`, as here |
| permanent lines | `cat .config/nixarchy/apps.nix` |
| queued changes | `.config/omarchy/plugins/nixarchy.pkg/bin/nixarchy-pkg pending` |
| console, logs | see D6 |

- Every argument is put in single quotes. One holding `'`, `\`, a control
  character or anything outside ASCII is refused: no command is built. The host
  must pass the D2 rule and follows `--`.
- Every call sets, on the command line, where it wins over the user's file:
  `BatchMode=yes`, `StrictHostKeyChecking=yes`, `ForwardAgent=no`,
  `ForwardX11=no`, `ClearAllForwardings=yes`, `RemoteCommand=none`,
  `PermitLocalCommand=no`, `RequestTTY=no`, `ConnectTimeout=5`, and a keep-alive
  that ends a dead connection after about 10 s. Also `SessionType=default`,
  `ForkAfterAuthentication=no`, `Tunnel=no` and `LogLevel=INFO`: measured, the
  first two in a user's file otherwise lose the answer, and a quiet log hides
  the reason of a failure.
- "No secret crosses SSH" means the plugin's: a VM's secrets and their
  references. `SendEnv` and `SetEnv` in the user's own file keep working as they
  do in a terminal; the plugin adds none.

**One login.** The connect call opens a shared connection; its socket is in
`$XDG_RUNTIME_DIR`, under a new fixed name for each time a host is picked. (Not
ssh's `%C`: measured, that differs between the calls when the host is reached
through a `ProxyJump`.) All other reads may only use that socket: they carry
`ProxyCommand=false`, so without it they fail instead of logging in. Measured:
144 ms for a login, 20 ms over the socket, four reads at once with no new login,
and none after the connection was lost.

- The connection is closed when the last surface closes, when another host is
  shown, or when the host is turned off. If the shell dies it closes itself
  after 15 idle seconds.
- Without `$XDG_RUNTIME_DIR` the hosts pane says remote hosts need it.

**No repeated logins.** After a failure nothing is tried again until the user
presses `u` or picks the host again. A login that is refused or needs a tap on a
security key must not repeat every 3 seconds.

### D5. The reads and the rows (O4, O7, O9)

A new `RemoteHost.qml`, held by `MicrovmState`, owns the remote processes.

- It uses the existing 3 s refresh of an open surface; no new timer. A read
  still running is not started twice. Limits: 30 s to connect, so a login may be
  approved on screen, and 15 s a read (`list` alone takes 1.4 s here).
- Each answer carries the number of the selection it was asked for. An answer
  for a host no longer shown is dropped.
- Rows come from the same parsers and `rowsFor`. The local reads, the lock, the
  bar icon and notifications keep using local data only.
- `actionsFor` gets `remote: true` and then returns at most console, logs and
  copy name. Create, describe, presets, apply, secrets, duplicate and stop-all
  are not drawn; their keys say "Not on a remote host yet". The functions that
  change something also refuse while a remote host is shown.
- `o` still shows this machine's build log.
- The overview works, without live memory and CPU figures.
- Opening a surface when none was open shows this machine.

### D6. Consoles and logs (O5)

In the usual terminal, each with its own login and window title
`<vm> on <host>`. Closing the panel does not end them.

| Action | Runs |
| --- | --- |
| Disposable console | `ssh -t … -- HOST nixarchy-vm console NAME` |
| Logs | `ssh -t … -- HOST journalctl …`, as here |
| Permanent console | `ssh -p PORT … dev@localhost`, carried through the host |

- The terminal keeps the strict host key and no-forwarding options but may ask
  for a passphrase (`BatchMode=no`), and never shares a connection.
- The permanent console logs in to the VM from this machine, so the private key
  stays here. It is offered under the same conditions as locally. The hop is a
  `ProxyCommand` of fixed text, the checked port and the checked host name, with
  the same options and the literal target `localhost:PORT`, so a `Host localhost`
  in the user's file cannot redirect it (measured). The VM's key is stored
  under `microvm-NAME.HOST`; a VM name has no dot, so VMs of two
  hosts on one port do not collide; ssh asks the user about it the first time.
- `Y` is not offered on a remote row in this release.

### D7. When a host cannot be shown (O6)

`Model.remoteProblem(exit, stderr)` picks the message from ssh's own words,
measured for each case but the last two:

| Case | The panel says |
| --- | --- |
| Refused, timed out, name not found | cannot reach it; is it on, and is the name right? |
| Permission denied | login refused; try `ssh HOST` in a terminal |
| Host key unknown | connect once in a terminal to check its key |
| Host key changed | its key changed; find out why before connecting |
| Command not found (127) | nixarchy is not installed there, or is not on PATH |
| Too old | what to update, from today's `upstreamVerdict` |
| Anything else | ssh's last line, cleaned and shortened |

Every message ends with "u tries again". If the connection is lost later, the
rows stay with the "may be out of date" note and the reason.

## Alternatives rejected

- **One list of all hosts.** One slow host would hold up everything, and row
  keys and the lock would all need a host.
- **Hosts in the plugin settings.** Typed by hand, and saving blanks the bar.
- **A login for each read.** Repeats prompts and can get an address banned.
- **Escaping awkward arguments.** Refusing is simpler to prove safe, and no
  valid name needs it.
- **`ssh -G` to list hosts.** Can run commands for hosts that are off.
- **Running the VM login on the remote host.** Needs a private key there.

## Risks

- **First exception to "argv arrays only".** ssh hands one string to the far
  shell. Held by the fixed command table, the quoting rule and its test.
- **A security key or password manager** asks once per connect, and once per
  terminal.
- **A login shell that prints text** breaks the JSON. The panel says the reply
  was not understood.
- **Login shells other than sh and bash** may work but are not tested.
- **`Match exec` in the user's file runs** when a host that is on is contacted.
  That is ssh's normal behaviour.
- **A remote that sets its own `XDG_CONFIG_HOME`**, or has no nixarchy.pkg,
  shows fewer details for permanent VMs.

## Verification

- O1: Node tests on `parseSshConfig` and the hosts file; offscreen pane test.
- O2: offscreen with a stand-in `ssh` that logs every call: none while closed,
  while the host is off, or before it is picked; the connection closed after.
- O3: offscreen, by key and by mouse.
- O4: Node tests on the rows; live check.
- O5: Node tests on each command; live check of one console and one log.
- O6: Node tests on ssh's recorded messages; live check of one failure.
- O7: offscreen with a stand-in that hangs, while a local start works.
- O8: login count on the throwaway server; live check.
- O9: Node tests on `actionsFor`, and a stand-in log holding only commands from
  the D4 table after every key was pressed.
- O10: existing tests, and the same pictures with no host on.
- Quoting: arguments sent through real `sh` and `bash` and compared; each
  refused character tested.
