---
status: approved
issue: 80
author: olafkfreund
---

# Intent: remote disposable VMs

Release 4 of the December roadmap, after remote hosts, see and connect (#76).
Release 5 adds remote configuration.

## Problem

The panel shows the VMs of another host and opens their consoles and logs, but
every key that changes something answers "Not on a remote host yet". To start,
stop, create or delete a disposable VM there, the user still opens a terminal,
logs in and types the command.

## Proposed outcome

- **O1.** On a selected remote host, a disposable VM can be started, stopped,
  restarted and deleted with the same keys and buttons as here.
- **O2.** A disposable VM can be created there, from the templates that host has,
  and started at once if asked.
- **O3.** The stop, restart and delete questions name the host as well as the VM,
  and so do the progress line, the build log's title and every failure.
- **O4.** A change goes to the host it was asked for, even if the user switches
  host, closes the panel or a VM of the same name exists elsewhere.
- **O5.** Closing the panel or switching host does not break off a change that is
  running. Its connection closes when the change ends.
- **O6.** One change at a time still holds, over all hosts together.
- **O7.** When the connection is lost during a change, the panel says that the
  result is not known and to look again. It never repeats the change by itself.
- **O8.** Before a VM is started, the panel checks that the host keeps the user's
  services running after logout. If it does not, nothing is started and the panel
  says what to run there.
- **O9.** Everything else stays refused on a remote host: permanent VMs, changing a
  template, shares, secrets, agent forwarding, forced stop, stop-all, presets, AI
  assist and apply.
- **O10.** On this machine everything looks and works as it does today.

## Affected users and systems

- Users with more than one nixarchy machine.
- `Model.js` (the remote command table, what a row offers, the questions and
  messages), `RemoteHost.qml`, `MicrovmState.qml` (the lock and the multi-step
  changes), the views and the create form, `README.md`, `docs/usage.md`,
  `AGENTS.md`.
- The other host: VMs are created, run and deleted there, as the login user.
  Nothing is installed there and no setting is changed.

## Constraints

- This is the first release that changes another machine. A host is still only
  contacted when it is on and picked.
- Commands stay a fixed table with quoted or refused arguments, all built by
  `Model.remoteArgv`. The only values that vary are a VM name and a template name,
  both checked first.
- No agent is forwarded to a VM started there, and no agent reaches the host.
- No secret crosses SSH.
- A delete acts only on a VM the host listed, after the question was answered.
- What the host sends, build output and errors included, stays untrusted text.
- Host names stay on this machine: not in notifications, tests, captures or this
  repository.
- Tests on real hosts use only VMs made for the test.

## Open questions

Approved 2026-12-31 under the owner's standing approval of 2026-12-30 ("i preapprove
all intent/spec and plans"), with the recommended answers.

1. **What if the host stops the user's services at logout?** Recommended: refuse to
   start and show the one command that fixes it. A VM that dies without a word when
   the connection closes is worse. The plugin does not run that command itself,
   because it changes a setting on the host.
2. **May a change keep the connection open after the panel closes?** Recommended:
   yes, until it ends. A first start can build for minutes. This widens the rule
   from #76 that nothing is connected while the panel is closed.
3. **Is a notification sent when a remote change ends?** Recommended: not in this
   release. It would have to leave out the host name, and "t1 is running" would then
   read as a VM on this machine.
