---
status: approved
issue: 80
intent: intent/2026-12-31-80-remote-disposable.md
---

# Spec: remote disposable VMs

Rules live in `Model.js` with Node tests; QML draws them. "Read" means read in the
installed `nixarchy-vm` on 2026-12-31, not run against another host.

## Design

### D1. The commands (O1, O2, O9)

A second fixed table beside `REMOTE_READS`. `Model.remoteStepArgv(host, socket,
step, values)` is the only way to build one, and it goes through `remoteArgv`:

| Step | Remote command | Limit |
| --- | --- | --- |
| `create` | `nixarchy-vm create NAME --template T` | 90 s |
| `run` | `nixarchy-vm run --detach --no-ssh-agent --no-gpg-agent NAME` | none |
| `stop` | `nixarchy-vm stop NAME` | 200 s |
| `rm` | `nixarchy-vm rm NAME` | 90 s |

- NAME passes the rules used here (`isVmName` to create, `isReportedName` for the
  rest). For `create` it must not be in that host's last list; for a change to an
  existing VM it must be. A `run` after a `create` is allowed by that create's exit 0
  alone. T is in the list of templates that host sent. No other value varies.
- The two `--no-…-agent` flags are sent only if the host's help names them. If it
  names any `--X-agent` flag without its `--no-X-agent`, or a lane this plugin does
  not know, nothing can be started there: a clone forwards by default, so a lane that
  cannot be turned off could be on.
- `stop` may wait for a lock and then up to 180 s, by that host's own setting; 200 s
  covers it.
- `run` has no limit because the first start builds. A dead connection ends it after
  about 10 s, through the keep-alive of the shared connection.
- `stop --force`, `--share`, `--ssh-agent`, `--gpg-agent`, `set-template`,
  `stop-agents` and `secret` are not in the table, so no key can send them.

Two reads are added to `REMOTE_READS`:

| Read | Remote command | When |
| --- | --- | --- |
| `templates` | `nixarchy-vm templates --json` | once after each login |
| `linger` | `busctl get-property org.freedesktop.login1 /org/freedesktop/login1/user/self org.freedesktop.login1.User Linger` | with each poll |

`busctl` is used because it needs no user name; `loginctl show-user` without one
prints nothing (tried on this machine).

### D2. Two steps, no waiting loop (O1)

Here, restart and delete stop the VM, poll the list until it says stopped, then go
on. On a remote host they are plain chains: `stop` then `run`, `stop` then `rm`.

- Read: `stop` returns 0 only once the VM is stopped, and gives up after 60 s. `run`
  and `rm` refuse a VM that is running. So a host with an older `stop` that returns
  early ends in a refusal with nothing deleted, not in a wrong delete.
- A step that fails ends the chain. A VM shown as stopped gets `rm` alone.
- The question fixes the chain. If the VM's state, template or owner differs when the
  answer comes, nothing is sent and it must be asked again, so "Delete" never turns
  into "stop and delete" unasked.

### D3. Whose change it is (O4, O5, O6)

A **target** is a small value, not an object: the host's name and the number of the
pick, or "this machine". A target of a host that was left is expired. It never reads as
this machine, even when the connection object is gone. `MicrovmState.opTarget` is the
target of the running change, and the `RemoteHost` object it needs is held with it.

- The lock stays the single one of today. While a change runs on any host, the
  others are refused with "Busy: …", which names the host. It covers what this panel
  sent. After a lost connection or a give-up the lock is free, though the command may
  still finish there; that host's own locks then keep two changes to one VM apart.
- Every step of a chain is built for `opTarget`, never for the host on screen.
- A question and the create form carry the target they were opened with, local ones
  included. On yes or submit the change runs only if that target is still the one on
  screen and, for a host, its list is good. Otherwise nothing is sent, here or there,
  and the panel says that the machine on screen changed. The form keeps what was typed.
- The change ends once: when the last command has exited or could not be started, and
  no step is left. Only then are the lock and the connection released.
- `leave()` on a held connection waits: switching host or closing the panel stops
  its polls but keeps the connection. When the change ends, the connection is closed
  if that object is no longer on screen.
- Picking that host again while its change runs takes the same object back, so there
  is no second login.
- `space` on that host in the hosts pane says "a change is running there" and leaves
  it on.

This widens one rule of #76: a connection may outlive the panel, for one change.

### D4. What a row offers (O1, O8, O9)

`REMOTE_VERBS` gains `start`, `startConsole`, `stop`, `restart` and `remove`, for
disposable rows only. Permanent rows keep console, logs and copy.

- They are offered only while the host is connected and its last `list` read
  succeeded, an empty one included. Before the first list, after a failed one or after a
  lost connection the rows stay, but only console, logs and copy remain.
- `start`, `startConsole` and `restart` also need the linger answer "yes". A "no"
  gives the reason "VMs on WORKSHOP stop when you log out; run there: loginctl
  enable-linger". No answer gives "could not check whether WORKSHOP keeps VMs running
  after logout". Restart is included, or a VM would be stopped and not started again.
- Pressing the key, Enter and Delete included, shows the reason. `c` works on a remote host; the
  other list keys keep "not on a remote host yet".

### D5. The questions and the texts (O3)

| Key | Question on a remote host |
| --- | --- |
| `s` on a running VM | Stop NAME on WORKSHOP? |
| `r` | Restart NAME on WORKSHOP? |
| `x` | Delete NAME on WORKSHOP, with all its state there? (running: "Stop and delete …") |

- Stop and restart ask nothing on this machine today, and that stays. On another
  host they ask, because a machine nobody is looking at may be in use. Cancel is the
  default, as for every question.
- Starting asks nothing. It cannot lose anything.
- The progress line, the log title and every failure end in "on WORKSHOP". When the
  change is on this machine and another host is on screen, they say "on this
  machine", as now.
- The spinner on a row is drawn only when `opTarget` is on screen.

### D6. The create form (O2, O9)

`c` on a remote host opens the same form with the title "New VM on WORKSHOP".

- It takes that host's rows and templates. Until the templates are read, the form does
  not open and the panel says so.
- Fields: name, template, start now. Kind is fixed to disposable. Shares, presets, the
  AI field and the permanent fields are not there.
- "Start now" is off and says why when the linger answer is not "yes".
- A name is checked against that host's VMs, so `t1` may exist both here and there.

### D7. When it goes wrong (O7)

- Exit 255 (ssh) or 124 (time limit): "The connection to WORKSHOP was lost while
  deleting NAME; whether it finished there is not known. u looks again". The chain
  ends and nothing is repeated.
- Any other exit: the host's last error line, cleaned and shortened as local ones are.
- `X`, giving up, ends only the ssh command here. The text then says "gave up waiting;
  it may still finish on WORKSHOP". It appears after a minute, as here, and on any
  host's view, since the lock holds everywhere. For a remote host it also covers a
  start, whose build is not on this machine and may hang while the connection is fine.
- No forced stop is offered for a remote VM.
- No notification is sent for a remote change.

### D8. This machine (O10)

With this machine as the target every command, text and chain is the one of today. The local
list, bar icon and stats never read `opTarget`.

## Alternatives rejected

- **Reusing the local wait loop on remote lists.** It needs polling with the panel
  closed. The far `stop` already waits.
- **A login of its own for each change.** Independent of the panel, but asks again for
  every security key or passphrase, and `BatchMode` would refuse some.
- **Running the change detached on the host** so that it survives a lost connection.
  Needs a helper or free shell text on the far side.
- **Turning lingering on from the panel.** Changes a setting on another machine.
- **Starting anyway when lingering is off, with a warning.** Works while someone is
  logged in there, then kills the VM without a word.
- **Typing the name to confirm a delete.** Not how this plugin asks; the host name in
  the question and Cancel as default are kept instead.

## Risks

- **First writes to another machine.** Held by the fixed table, the checks on both
  values, the captured host and the questions.
- **The wrong host.** The worst mistake here: `t1` exists on both and the wrong one is
  deleted. Held by D3 and tested with VMs of the same name on two hosts.
- **A connection lost in a build.** The build may go on, or stop, on the host. The
  panel says that it does not know.
- **A template that forwards agents by default** (`nixarchy-clone`). Held by the
  `--no-…-agent` flags of D1.
- **A VM replaced by another of the same name** between `stop` and `rm`, or with the
  same template and owner while a question is open. The CLI knows a VM by its name
  only, and a delete on this machine has the same gap. It is a moment long; accepted.
- **Lingering turned off between the check and the start.** A few seconds; accepted.
- **Two people on one host.** The host's own locks decide; the loser sees a refusal.

## Verification

- O1: Node tests on each step's command and each chain; offscreen, every key against a
  stand-in `nixarchy-vm` behind a throwaway `sshd`; live, one test VM.
- O2: Node tests on the form with a host's templates; offscreen; live.
- O3: Node tests on each text; offscreen, each question read back.
- O4: offscreen, `t1` here and on two hosts: switch host with a question open, with a
  form open, and between `stop` and `rm`; leave and pick the same host again; go back
  to this machine with a remote question open, and the reverse. Each log holds only its own commands.
- O5: offscreen, close the panel and switch host during a slow `run`: it ends with
  exit 0, then no socket and no `ssh` process is left.
- O6: offscreen, a local change during a remote one, and the reverse, are refused.
- O7: offscreen, end the test connection during `stop` and during `run`, and freeze the
  test server with the socket open: the text, one command in the log, no second one.
- O8: Node tests on yes, no and no answer; offscreen, a refused start or restart sends
  nothing.
- O9: Node tests on `actionsFor` for every verb; offscreen, every key pressed, only
  table commands in the log.
- O10: the existing tests unchanged, and the local command log the same as before.
