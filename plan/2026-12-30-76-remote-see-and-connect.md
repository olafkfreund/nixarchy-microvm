---
status: approved
issue: 76
spec: spec/2026-12-30-76-remote-see-and-connect.md
tiers:
  1: "standard — text parsing in Model.js, with Node tests"
  2: "heavy — commands that cross a remote shell; quoting and ssh options are the security boundary"
  3: "standard — which actions a remote row offers, with Node tests"
  4: "heavy — connections, late answers and closing are concurrency"
  5: "standard — a pane and view wiring, checked offscreen"
  6: "light — documentation, with the existing key-table test"
  7: "heavy — proves the connection rules against a real sshd; no other check covers them"
  8: "standard — live check on the desktop, read-only on the other host"
reviewers:
  - codex          # plan review (agent-team: plan reviewer)
  - codex (diff)   # diff review after step 7: Claude implements, so another provider reviews
files:
  - Model.js
  - RemoteHost.qml                   # new: the remote processes
  - MicrovmState.qml
  - MicrovmView.qml
  - VmList.qml
  - ShortcutSheet.qml
  - flake.nix                        # RemoteHost.qml in the package
  - tests/harness.js
  - tests/model/*.test.js            # new: remote.test.js
  - README.md
  - docs/usage.md
  - AGENTS.md                        # layout, the rule for remote commands
  - plan/2026-12-30-76-remote-see-and-connect.md
dependencies: []
---

# Plan: remote hosts, see and connect

All steps stay with the manager: each builds on the one before, so there is no
`coders:` entry. Line numbers are on `main` at e2b6ca8.

## Approved decisions (from the intent and spec)

- Read-only on the other host. One host on screen at a time; the header names it.
- Names come from `~/.ssh/config` and one level of `Include`; all are off until
  turned on. A host is contacted only when it is on, picked, and a surface is
  open. Opening a surface when none was open shows this machine.
- "On" is kept in `~/.config/nixarchy/microvm/hosts`, one name a line. The
  plugin never rewrites a file it cannot fully read back.
- Remote commands come from a fixed table. Arguments are single-quoted; one with
  `'`, `\`, a control character or non-ASCII is refused.
- One login, shared by all reads, closed with the last surface. Reads cannot log
  in by themselves. A failure is not retried until `u` or a new pick.
- Host keys are never accepted for the user, and no agent is forwarded.
- Consoles and logs open in a terminal with their own login.
- `ssh -G` is never run on the user's configuration.
- `SendEnv` and `SetEnv` in the user's file keep working; the plugin adds none.
- The bar icon, the lock and notifications use local data only.
- No live CPU or memory figures and no `Y` for remote VMs in this release.

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 names from the SSH configuration, each on or off | Node tests; step 5 | pre-merge |
| O2 no contact unless on, picked and open | step 7, call log | pre-merge |
| O3 one key and one button switch; the host is named | step 5 | pre-merge |
| O4 the list shows the host's VMs with the same states | Node tests; step 8 | pre-merge |
| O5 console and logs open in a terminal named after the host | Node tests; step 8 | pre-merge |
| O6 a host that cannot be shown says why | Node tests; step 7 | pre-merge |
| O7 a slow host freezes nothing | step 7 | pre-merge |
| O8 one login while the panel is open | step 7, sshd's log | pre-merge |
| O9 nothing can be changed there | Node tests; step 7, call log | pre-merge |
| O10 with no host on, all is as before | existing tests; step 5 | pre-merge |

## Steps

Steps 1 to 3 write the tests first, in `tests/model/remote.test.js`, and record
the failing run.

1. `Model.js`: names and the hosts file (D1 to D3).
   - `isHostName(v)`: `/^[A-Za-z0-9_.][A-Za-z0-9._-]{0,252}$/`.
   - `parseSshConfig(text)` → `{names, includes}`. Keywords in any case, `Host a`
     and `Host=a`, quoted words, comments. `Host` patterns with `*?!` give none.
   - `sshConfigArgv(home)` and `sshIncludeArgv(home, includes)`: `timeout 2 find
     -L …` with the presets' framing (2688), 64 KiB a file, 32 files. A wildcard
     only in the last part, given to `-name` as is. The include's folder must be
     absolute after `~/` and `~/.ssh` are filled in.
   - `parseHostsFile(text)` → `{on, clean}`; `clean` is false when any line is
     not a valid name. `hostsFileText(on)` sorts and ends each line.
   - `hostRows(names, on, shown)`: this machine first, then by name; `gone` for
     one that is on but not in the configuration. At most 200.
   → verify by `node tests/run.js`: the shapes above, a line mixing names and
   patterns, an include inside an include not followed, every limit at and one
   over; the two `find` commands run on a made-up folder; `parse(write(x)) == x`;
   a comment makes the file unclean; a name starting with `-` is never offered
   Deps: none
   Traps: Model.js is pure; test names are invented, never the owner's hosts.
2. `Model.js`: commands and messages (D4, D6, D7).
   - `REMOTE_READS`: `help`, `list`, `units`, `apps`, `pending`, each a fixed
     argv; `list`, `help` and `units` reuse 1706-1709. `remoteLine(argv)` quotes,
     or returns null.
   - `SSH_FIXED`: the options of spec D4. `remoteArgv(host, command, mode)` is
     the only function that builds an ssh command to a host; everything below
     goes through it. `mode` is `{kind, socket}`:
     - `connect`: `timeout 30 ssh`, `ControlMaster=auto`, `ControlPersist=15`.
     - `read`: `timeout 15 ssh`, `ControlMaster=no`, `ProxyCommand=false`.
     - `close`: `timeout 2 ssh -O exit`, no command.
     - `terminal`: `ssh -t`, `ControlMaster=no`, `ControlPath=none`,
       `BatchMode=no`.
   - `remoteSocket(runtimeDir, instance, gen)` = `<runtimeDir>/nmv-<instance>-<gen>`,
     passed as is to connect, read and close. Null for a runtime folder that is
     not an absolute plain path (no `%`, `$`, space or quote) or a result over 80
     bytes, since ssh adds a suffix and a socket path ends at 107.
   - Terminals, through `tui` with `--title=<vm> on <host>`:
     `remoteConsoleTarget(row, state, host, keys, home)` and
     `remoteLogsArgv(row, host)`. The permanent console extends `sshCommand`
     (1857): the terminal options, `HostKeyAlias=microvm-NAME.HOST`,
     `StrictHostKeyChecking=ask` for the VM only, and a `ProxyCommand` that is a
     second full ssh with the fixed options, `ControlPath=none` and
     `-W localhost:PORT -- HOST`. No `%` tokens: a `Host localhost` in the user's
     file could change them.
   - App id: `org.omarchy.microvm-console-KIND-NAME.HOST`. A VM name has no dot,
     so it cannot equal another VM's or a local one.
   - `remoteProblem(code, stderr)`: the table of spec D7, plus 124 (no answer in
     time). Unknown text: the last line, through `sanitize`, 200 characters.
   → verify by `node tests/run.js`: every built line sent through real `sh` and
   `bash` gives back exactly the arguments; each refused character; the options
   present in every command, both clients of the hop included, and before the
   host; aliases and app ids of `a-b`/`c` and `a`/`b-c` differ; the recorded ssh
   messages
   Deps: 1
   Traps: this is the one exception to "argv arrays only"; the `ProxyCommand` is
   also read by a shell, so only fixed text, a checked port and a checked host go in.
3. `Model.js`: what a remote row offers (D5).
   - `actionsFor` (2005): with `state.remote`, only `console`, `logs` and `copy`,
     under the same conditions as today; a stopped disposable VM has no enter.
   - `hiddenReason` (2153): "not on a remote host yet" for the verbs that change
     something, and "start it on that host first" for a stopped console.
   - `listActions`, `listLegend` (2113), `emptyText` (962), `SHORTCUTS` (`h`):
     with `remote`, only log, view, hidden, sort, hosts, keys, close.
   - `remoteState(help)`: the features object for a remote view, from
     `upstreamVerdict(help, "", false)`; every changing feature off.
   - `remoteRead(read, code, out, err, last)` → `{ok, value, stale, failed}`, one
     place that decides what an answer means. `list` uses `isTooOldList` (275) and
     `isJsonList`, because the parsers turn nonsense into an empty list. 255 and
     124 are connection failures for every read: the last good value stays.
     `apps`: any other non-zero code means no lines. `pending`: unsure.
   → verify by `node tests/run.js`: rows from fixtures with a disposable, a
   unit-only, a configured and a queued VM equal the local rows for the same
   text; an empty host, a malformed list, a too old one and a lost connection
   after a good read are four different results. For every kind, runtime and
   ownership, no verb beyond the three; without `remote`, every existing list test unchanged
   Deps: 2
   Traps: the footer names only keys that work.
4. `RemoteHost.qml` and `MicrovmState.qml` (D3 to D5).
   - `RemoteHost.qml`: `host`, `phase` ("", connecting, ready, failed),
     `problem`, `allRows`, `stale`, `gen`. `show(host)`, `poll()`, `retry()`,
     `leave()`. Every process carries the `gen` it was started under; an answer
     with an older one is dropped.
   - Connect first, alone; then list, units, and apps followed by pending. The
     last two are committed together, so a line is never paired with an older
     answer. `cat` failing means no lines; `pending` failing means unsure.
   - A failed connect sets `failed` and stops. A read that fails later keeps the
     rows and marks them out of date; when ssh itself failed (255) or a read
     timed out, phase is `failed` too.
   - Each pick has its own socket name, so an old connection can never serve a
     new pick, even A, B, A.
   - `leave()`: `gen` goes up, then connect and reads are ended. The close for
     that socket runs when the connect has exited, or at once if it already had:
     a close sent earlier would find no socket and leave the login behind. The
     next connect starts after the old close and checks again that its host is
     still the one picked and a surface is open.
   - `MicrovmState`: `remoteHost`, `showHost(name)`, `setHostOn(name, on)`, the
     hosts file as a `FileView` (it makes missing folders; tried), the config
     reads, once per opening of the pane. Only "does not exist" counts as an
     empty hosts file; any other read error, or an unclean file, refuses to
     write. The list in use changes on `saved`, not before; on `saveFailed` it
     stays. Turning off the shown host goes through `showHost("")`. `showHost`
     refuses a host that is off, gone, or without a runtime folder. `refresh()` (279) also calls `poll()`. Last surface closed
     (`onActiveChanged`): `showHost("")`.
   - What the view reads: `viewAllRows`, `viewRows`, `viewCounts`,
     `viewFeatures`, `viewReachable`, `viewError`, `viewStale`; the local values
     when no host is shown. `Panel.qml` keeps the local ones.
   - `dispatch` (view 356) finds the row in `viewAllRows` and passes the shown
     host with it. `console_(row, host)` (726) and `logs(row, host)` (754) build
     the remote target when there is one, and refuse when it is no longer the
     shown host. The console of a VM just started here (656, 1224) stays local.
   - Refusal at the entry points when a host is shown: `start`,
     `startForwarding`, `stop`, `restart`, `remove`, `submit`, `stopAgents`,
     `forceStop`, `importSecret`, `clearSecrets`, `apply`, `askAgent`, `copySsh`.
     Not in `run`/`advance`, so a local operation already running can finish.
   - `status` adds the phase, the number of remote reads, and whether a host is
     shown.
   → verify by `node tests/run.js`, `nix flake check`, `qmllint`; behaviour in 7.
   Offscreen, on the hosts file's bytes: a comment, an unreadable file, a
   read-only file in a writable folder and a read-only folder each stay as they
   were, with the reason shown and nothing turned on
   Deps: 3
   Traps: no new timer; a `Process` still running drops a new command; the
   singleton outlives every view.
5. `MicrovmView.qml`, `VmList.qml`, `ShortcutSheet.qml` (D1).
   - Mode `hosts` beside `secrets` (446-505): list, box, enter, space, esc,
     mouse, StepBar. `h` in `handleTextKey` (595) and in `earlyKeys` (692), since
     the shell's catcher keeps `h`; a header button (766). `earlyKeys` already
     stands aside while a question is open, so `h` still moves between its buttons.
   - Not on a remote host, by key, button or IPC, with the reason shown:
     `openForm` (248, which `c`, `i`, presets, the IPC create at Panel 80 and
     Menu 75, and a deferred request all use), and `X` with its footer button
     (628, 1493), which would give up on this machine's running change.
   - Header (743): "MicroVMs on HOST" in the accent colour. All data reads in the
     view move to the `view…` names. Local questions and forms that are open when
     the other surface picks a host stay open and are refused with "switch back
     to this machine first"; the form keeps its text.
   - Connecting and failed states in the empty-list text and the note line; `u`
     calls `retry()` when failed. Overview without figures.
   → verify offscreen, with a stand-in `ssh`: by key and by mouse, pick, turn on
   and off, gone host, read-only hosts file; pictures at both widths and a light
   theme; with no host on, the list looks as before apart from the button;
   `h` in the forced-stop question; the configuration read once per opening and
   not while polling
   Deps: 4
   Traps: a click on the box must not also show the host; no hex colours; plain
   text for everything a host sent.
6. Docs: README (key table, a "Remote hosts" part), `docs/usage.md` (setup,
   limits, messages), `AGENTS.md` (layout; the rule for `remoteArgv`; the
   exception in "Argv arrays only"; the hosts file). `flake.nix` `files` gets
   `RemoteHost.qml` in step 4, where the file appears.
   → verify by `node tests/run.js` (key-table test), `nix flake check`
   Deps: 5
   Traps: never the words of the `pacman` check.
7. Connection checks, offscreen view against a throwaway `sshd` on 127.0.0.1
   with its own keys and its own ssh configuration.
   - One login in sshd's log over 30 s of polling; none after a failure until
     `u`; no process and no socket left after closing. Direct and through a
     `ProxyJump`.
   - The ssh configuration also asks for a fork, no session, quiet logs, agent
     and port forwarding, its own shared connection, and another `localhost`.
   - No `ssh` call with every host off, with a host on but not picked, or closed.
   - Frozen server: the view answers, and a local start (stand-in) completes.
   - Late answer: pick A, then B while A is slow; A's rows never show.
   - Close during the login; close and reopen at once; A, B, A; close one of two
     surfaces (the connection stays).
   - A VM called `web` here, on A and on B: console and logs from each view start
     exactly that machine's command, in its own window.
   - Press every key and footer button on a remote row, with a local restart
     running that was started from the other surface: the far side receives only
     the table's commands, the local command log gains nothing, and the restart
     finishes.
   - A permanent console through the test server to a second one, with
     `Host localhost` remapped.
   - Unknown and changed key, refused login, missing and old nixarchy: the right
     message each.
   → verify by each result above
   Deps: 6
   Traps: signal only the test server's own process ids, taken from its pid file
   and `pgrep -P`, never by name: on 2026-12-30 a match by name paused two real
   sessions. Keep each script under a minute; run independent ones side by side.
8. Live check, `AGENTS.md` "Verifying live". Ask the owner first, for the desktop
   and for the name of a host.
   - Save `shell.json`, `apps.nix`, `services.nix` and the hosts file if any.
   - Turn the host on, pick it: its VMs equal what `nixarchy vm list` and
     `systemctl list-units 'microvm@*' --all` print there. Open one console and one log; the window title names the host. Pull
     up one failure with a made-up name in a temporary ssh configuration include,
     only if the owner agrees; else step 7 stands for O6.
   - Close: no connection left. Teardown: hosts file as before, plugin link and
     `shell.json` back, bar healthy.
   → verify by the results above
   Deps: 7
   Traps: only read on the other host; a test VM there is started by hand, by the
   owner or with their yes; its name goes in no commit, picture or issue.

## Not proven before the merge

- Login shells other than `sh` and `bash`, and security keys.
- A real permanent VM's console through a host, unless the owner's host runs
  one; step 7 proves the route.

## Post-merge

1. Retake the captures, as its own task, with an invented host name.

## Tests

`node tests/run.js` (254 today, all still passing, plus the new ones),
`nix flake check`, `nix flake check --all-systems --no-build`, and
`omarchy plugin validate` on a fresh clone.

## Rollback

Revert the merge commit. The hosts file stays behind and is ignored by older
versions. No other format changes.

## Deviations

- Steps 4 and 5 are one commit: `console_` and `logs` now need the host the row
  came from, so the state without the view would leave both keys dead.
- `RemoteHost.qml` is made anew for each pick and destroyed after its close,
  instead of one object with a `gen`. An old answer then has nowhere to land,
  and since each pick has its own socket, the next connect does not wait for
  the old close. `retry()` is `showHost` on the same host. Checked in step 7:
  slow A then B, A-B-A, close during the login.
- `viewReachable`, `viewError` and `viewStale` are not separate properties: the
  view reads `remoteView` and `remote.stale`.
- Permanent VMs of a host appear once its `apps.nix` has been read, not before:
  without the line each one claimed to be declared in the flake.
- `VmList.qml` and `ShortcutSheet.qml` needed no change.
- Step 8: no second machine was tried. The host the owner named is the one this
  session runs on, so its real nixarchy was read over ssh through a throwaway
  sshd on 127.0.0.1, without stand-ins. The desktop request for control expired
  unanswered (the owner was at another machine), so no key was sent there: the
  menu was opened by IPC only, and the bar popup not at all, because that bar
  loads no target for this widget, with the owner's own build either.
- `AGENTS.md` also gained "Install, configure and use", asked for by the owner
  at step 8.

## Evidence

- 1 red: `node tests/run.js` → 254 passed, 5 failed (the new tests, before the code)
- 1: `node tests/run.js` → 259 passed, 0 failed
- 2 red: `node tests/run.js` → 259 passed, 7 failed (the new tests, before the code)
- 2: `node tests/run.js` → 266 passed, 0 failed
- 2: the built commands run by the real ssh against a throwaway sshd on 127.0.0.1, through a `ProxyJump`, with `Host localhost` remapped → connect 202 ms, units and apps about 25 ms, one login on the host, a read after the close fails without logging in
- 3 red: `node tests/run.js` → 266 passed, 5 failed (the new tests, before the code)
- 3: `node tests/run.js` → 271 passed, 0 failed
- 4 red: `offscreen r1 scenario against the code of step 3` → "starts on this machine" and "h opens the pane" fail, then a crash on the missing `hostRows`
- 4: `node tests/run.js` → 274 passed, 0 failed; `qmllint` on 10 files → rc 0
- 4: `offscreen r4: hosts file with a comment, unreadable, read-only, in a read-only folder` → each refused with its reason, bytes unchanged, nothing turned on
- 5: `offscreen r1 and r4, real view, keys and mouse` → 40 and 14 ok, 0 bad; older checks 28 and 19 ok, 0 bad
- 6: `node tests/run.js` → 274 passed, 0 failed (the key table test included); `nix flake check` → all checks passed; `--all-systems --no-build` → rc 0
- 7 red: `offscreen r1 against the throwaway sshd` → TypeError "Cannot call method 'indexOf' of undefined": a remote view had no forwarding list (fixed in steps 4 and 5)
- 7: `offscreen r5, 30 s of polling` → 1 login, 48 reads, one socket while shown, none after closing; r6 the same through a `ProxyJump`
- 7: `offscreen r2` → refused login, unknown key, changed key, unreachable: the right message each, no second try in 3.3 s; a configuration with fork, no session, quiet logs, forwarding and its own shared connection still works and leaves no socket
- 7: `offscreen r3` → missing nixarchy, old nixarchy, noisy login shell, cut connection: named; rows kept and marked; no retry in 6.5 s
- 7: `offscreen r4` → 0 ssh calls with a host on but not picked; `h` stays inside a question; a form left open is refused and keeps its text
- 7: `offscreen r7` → every letter and digit and every footer button on a remote row during a local restart: the far side got only the five table commands, the restart finished; close during login, reopen, A-B-A; with the server frozen the view answered in 85 ms and a local start completed
- 7: `offscreen r8` → a frozen host is given up on after 14.6 s, `u` gets it back
- 7: `permanent console argv through one test server to a second, with Host localhost remapped` → exit 0, ran on the second
- 7: `offscreen r5 and r6, one of two surfaces closed, then both` → the socket `nmv-…-1` is there after the first and gone after the second; 1 login direct, 2 through the jump (one each on the jump and the target)
- 7: `offscreen r1, l and enter on "web" here, on boxa and on boxb` → `journalctl --user -u nixarchy-vm-web.service` and `nixarchy-vm console web`, run here, `ssh … -- boxa` and `ssh … -- boxb`; console windows `…-disposable-web`, `…-disposable-web.boxa`, `…-disposable-web.boxb`
- 7: `node tests/run.js` → 276 passed, 0 failed; `nix flake check` → rc 0; `offscreen r1 to r8` → 90 ok, 0 bad; older checks 28 and 19 ok
- 8: `the plugin's reads over ssh against the real nixarchy of this machine` → connect 147 ms, list 1.4 s, the same VMs and states as `nixarchy-vm list --json`; no permanent VM exists there, `systemctl list-units 'microvm@*' --all` prints nothing
- 8: `the plugin's log and console commands for a test VM t1, over ssh` → 17 log lines; the console attached inside the guest (`t1 login: dev`, hostname t1); t1 removed after
- 8: `build installed on the desktop, menu opened by IPC` → hosts button and `h hosts` shown, no plugin error in the log, bar healthy; the owner's plugin link back, `shell.json`, `apps.nix` and `services.nix` identical
- 8: `offscreen pictures at 456 and 1028 px, dark and light palette` → list, hosts pane and failure read well
- O1: `node tests/run.js` → 276 passed, the configuration and hosts file tests among them; `offscreen r1` → names listed, all off
- O2: `offscreen r4, call log` → 0 ssh calls with a host on but not picked; `offscreen r1` → no reads in 4 s after closing
- O3: `offscreen r1 and r4` → `h` and the header button open the pane, the title says "MicroVMs on boxa"
- O4: `node tests/run.js` → remote rows equal local rows for the same answers; step 8 → equal to the real list
- O5: `offscreen r1` → windows titled "web on boxa"; step 8 → a real console and log
- O6: `offscreen r2 and r3` → each cause named
- O7: `offscreen r7` → frozen server, the view answered in 85 ms
- O8: `offscreen r5, sshd log` → 1 login in 30 s
- O9: `offscreen r7, far side log` → only the five reads after every key and button
- O10: `offscreen, the checks from before` → 28 and 19 ok, 0 bad; the menu with no host on looks as before apart from the button

## Review triage

- codex r1: 9 findings
- codex r1 F1 [blocker] console and logs of a remote row still run here => fixed (step 4, and the three-hosts test in step 7)
- codex r1 F2 [blocker] X, c and the IPC create still act here from a remote view => fixed (step 5, and the running-restart test in step 7)
- codex r1 F3 [blocker] %C gives connect and reads different sockets behind a ProxyJump => fixed (spec D4, step 2; reproduced, then gone with a fixed name)
- codex r1 F4 [blocker] the console hop trusts %h, may share a connection, and its key name can collide => fixed (spec D6, step 2; tried with a remapped localhost)
- codex r1 F5 [blocker] SendEnv and BatchMode in the user's file => fixed (BatchMode=no in terminals; spec D4 says SendEnv stays the user's choice)
- codex r1 F6 a login that ends after closing leaves a connection => fixed (step 4, order of closing; step 7)
- codex r1 F7 the hosts file check does not prove an edit survives => fixed (step 4, on the file's bytes)
- codex r1 F8 broken data can look like an empty host => fixed (step 3, remoteRead)
- codex r1 F9 one command function, include limits, read counts, h in the question => fixed (steps 1, 2 and 5)
- codex-diff r1: 7 findings
- codex-diff r1 F1 [blocker] included files over the limit are read before being dropped => fixed (7629cf256)
- codex-diff r1 F2 a cut-off configuration read is parsed as if complete => fixed (7629cf256)
- codex-diff r1 F3 a failed refresh is hidden when the last good list was empty => fixed (7629cf256)
- codex-diff r1 F4 picking a failed host again does not retry => fixed (7629cf256)
- codex-diff r1 F5 u does not re-check a host whose nixarchy was too old => fixed (7629cf256)
- codex-diff r1 F6 a refused assist says nothing on the surface that asked => fixed (7629cf256)
- codex-diff r1 F7 step 7 evidence shows neither the two-surface state nor the commands for same-named VMs => fixed (plan/2026-12-30-76-remote-see-and-connect.md)
