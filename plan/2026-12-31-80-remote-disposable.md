---
status: draft
issue: 80
spec: spec/2026-12-31-80-remote-disposable.md
tiers:
  1: "heavy — the commands that change another machine; the table and its checks are the security boundary"
  2: "standard — what a row offers, questions, texts and the form, with Node tests"
  3: "heavy — whose change it is, and closing a connection late, are concurrency"
  4: "standard — view wiring, checked offscreen"
  5: "light — documentation, with the existing key-table test"
  6: "heavy — proves the wrong-host and lost-connection rules against a real sshd; no other check covers them"
  7: "heavy — creates and deletes a VM on a real second host"
reviewers:
  - codex          # plan review (agent-team: plan reviewer)
  - codex (diff)   # diff review after step 6: Claude implements, so another provider reviews
files:
  - Model.js
  - RemoteHost.qml
  - MicrovmState.qml
  - MicrovmView.qml
  - CreateForm.qml
  - ShortcutSheet.qml
  - tests/model/*.test.js            # new: remote-change.test.js; remote.test.js where it says "nothing changes"
  - README.md
  - docs/usage.md
  - AGENTS.md                        # the rule "a remote host is only read" changes
  - plan/2026-12-31-80-remote-disposable.md
dependencies: []
---

# Plan: remote disposable VMs

Lets the panel create, start, stop, restart and delete the disposable VMs of the
remote host on screen. Every step stays with the manager: they build on each other.
Line numbers are those of c38bebf.

## Approved decisions (from the intent and spec)

- One fixed table, `REMOTE_STEPS`, in `Model.js`: `create NAME --template T`,
  `run --detach [--no-ssh-agent] [--no-gpg-agent] NAME`, `stop NAME`, `rm NAME`. Only
  NAME and T vary. All go through `remoteArgv`. Limits: 90 s, and none for `run`.
- Two new reads: `templates` (once a login) and `linger` (each poll, `busctl`).
- Restart is `stop` then `run`; delete of a running VM is `stop` then `rm`. The far
  `stop` returns 0 only when the VM is down, and `run` and `rm` refuse a running one.
  No remote wait loop.
- `MicrovmState.opHost` is the `RemoteHost` object a change was started on; null here.
  Every step of a chain uses it. The lock stays one for all hosts.
- A question and the create form capture the object. It must still be on screen and
  connected at yes; else nothing is sent.
- `leave()` on `opHost` waits for the change. Picking that host again takes the same
  object back. It cannot be turned off meanwhile.
- `start`, `startConsole` and `restart` need linger "yes"; no answer is a refusal too.
- Stop, restart and delete ask, with VM and host in the question. Start does not.
- 255 or 124: "not known", and never repeated. `X` ends only the local ssh.
- No forced stop, no notification, no secrets, shares, forwarding, template change,
  presets or AI there. Permanent rows keep console, logs and copy.
- This machine behaves as before.

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 start, stop, restart, delete on a remote host, same keys and buttons | Node tests of steps 1 and 2; step 6 key run; step 7 | pre-merge |
| O2 create from that host's templates, started if asked | Node tests of the form; steps 6 and 7 | pre-merge |
| O3 questions, progress, log title and failures name the host | Node tests on each text; step 6 | pre-merge |
| O4 a change goes to the host it was asked for | step 6, `t1` on three machines | pre-merge |
| O5 closing or switching does not break off a change; the connection then closes | step 6 | pre-merge |
| O6 one change at a time over all hosts | step 6 | pre-merge |
| O7 a lost connection says the result is not known, nothing is repeated | step 6 | pre-merge |
| O8 no start without lingering, with what to run | Node tests; step 6 | pre-merge |
| O9 everything else stays refused | Node tests over all verbs; step 6 key run | pre-merge |
| O10 this machine as before | all existing tests; local command log in step 6 | pre-merge |

## Steps

1. `Model.js`: commands and what their ends mean (D1, D2, D7).
   - Beside `REMOTE_READS` (2051): `templates`, `linger`. `remoteRead` (2155) parses
     them: `parseTemplates`; `b true` is "yes", `b false` is "no", anything else, a
     non-zero exit included, is "unknown". A failed `linger` or `templates` does not
     mark the list out of date.
   - `remoteStepArgv(host, socket, step, v)`, `v` = {name, template, templates, vms,
     noForwarding}. `create`: `isVmName(name, "disposable")`, `isTemplate`. Others:
     `isReportedName` and the name is in `vms`. Unknown step or bad value: null.
   - `remoteArgv` (2095): mode `step`, as `read` (shared socket only,
     `ProxyCommand=false`), with `timeout 90`, or no `timeout` for `run`.
   - `remoteChain(verb, row or form, state)` → the list of step names, or null.
   - `remoteStepFailure({verb, name, host, code, stdout, stderr})`: the "not known"
     text for 255 and 124, else what `processFailure` (3176) says, with the host.
   → verify by `node tests/run.js`: each command exactly; names with quotes, `-x`,
   spaces, newlines, or not in the list refused; no output of any step contains
   `--force`, `--share`, `--ssh-agent`, `secret`; round trip through sh and bash as at
   remote.test.js:110
   Deps: none
   Traps: `isReportedName` also accepts old names; `oldStyleName` rows stay without
   actions (2334).
2. `Model.js`: offers, questions and the form (D4, D5, D6).
   - `REMOTE_VERBS` (2330) and the filter (2369): console and logs for all, plus the
     five for disposable rows. `remoteState` (2189) gains `live`, `linger`, `mutating`,
     `noForwarding`. Not live: console, logs, copy. Linger not "yes": also without
     start, startConsole, restart.
   - `hiddenReason` (2478 on): not connected, lingering off, could not check, not yet.
   - `changesSomething` (2184): `c`, `s`, `r`, `x` leave the refused set on a
     disposable row; on a permanent one the reason comes from `hiddenReason`.
   - `listActions` (2466): `create` for a live remote; all others stay off.
   - `remoteQuestion(verb, row, host)`; `hostTail(host, shown)` gives " on HOST",
     " on this machine" or "".
   - The form: `visibleFields` (1580) with `remote: true` leaves name, template and
     start now, no kind choice. `validateForm` (1358): permanent, shares or editing are
     errors on a remote; start now needs linger "yes".
   → verify by `node tests/run.js`; the tests at remote.test.js:249 and 264 are
   rewritten to the new lists, every other existing test passes unchanged
   Deps: 1
   Traps: a new verb must not reach a remote row by default: the list stays an
   allow-list.
3. `RemoteHost.qml`, `MicrovmState.qml` (D3, D7).
   - `RemoteHost`: `templates`, `linger`, reads for both; `templates` asked after
     `help`. `property bool held`; `leave()` while held sets `leaveDue` and stops the
     reads; `unhold()` leaves if due and not on screen again.
   - `MicrovmState`: `opHost`. `startRemote(remote, verb, target)`: checks that
     `remote === root.remote`, phase ready, row still in its list, the verb still
     offered, not mutating; builds **all** argvs of the chain; sets `opHost`, holds;
     then the queue of today. The chain ends in `next` {kind: "stream"} for a start or
     restart; its argv is the one built, not `runDetachArgv`.
   - `run` (519) takes the upstream verdict of the target host. `advance` (708) and
     `beginStream` (678) take the ready argv.
   - Every place that ends an operation goes through one `endOp()`: `finishAction`
     (698), both `onExited` (1316, 1398), `abandon` (829) and `queueWatchdog`. It
     clears `opHost` and releases the hold.
   - `actionProcess` and `streamProcess` failures use `remoteStepFailure` when `opHost`
     is set; `offerForce` and `notifyEvent` are skipped.
   - `consoleAfter` (621) carries the host and uses `remoteConsoleTarget`.
   - `showHost` (317): a pick of `opHost`'s host takes the object back. `setHostOn`
     (334) refuses to turn it off. `refreshNow` (444) does not replace a held object.
   - `start`, `stop`, `restart`, `remove`, `submit` branch on the captured remote;
     all other callers of `localOnly()` (351) keep it.
   - `streamHost`, set with `streamTitle`, stays after the end for `o`.
     `statusJson` gains `opRemote` (yes or no, never the name) and `held`.
   → verify by `node tests/run.js`, `nix flake check`, `qmllint`; behaviour in 6
   Deps: 1, 2
   Traps: `Process` drops a new command while running; a late `Qt.callLater` belongs to
   an older operation (`opSeq`); `queue` empties before the last exit; the local path
   must not read `opHost`.
4. `MicrovmView.qml`, `CreateForm.qml`, `ShortcutSheet.qml` (D3, D5, D6).
   - `dispatch` (371): on a remote row, stop, restart and remove go through `ask` (564)
     with the captured `RemoteHost`; start and startConsole directly.
   - `openForm` (262): on a live remote with templates, `createForm.start` gets the
     remote's rows, templates and features, bound to the captured object, not to the
     screen (924-927). Submit passes the object. A deferred `formRequest`, a preset and
     `i` stay local only.
   - Key guard (663): only what is still refused. Progress and log titles (526, 1645,
     1696) use `hostTail`. `X` and its button (687, 1679, 1697) show on any host while
     a change can be given up. `pendingKey` (1469) only when `opHost` is on screen.
   → verify by step 6, and `nix flake check` (colours, files-list)
   Deps: 3
   Traps: panel and menu share one state, so a host can change under an open question;
   `escape` in the form keeps what was typed today.
5. Docs: README (key tables, "Remote hosts" at 200), `docs/usage.md` (what works there,
   lingering, "result not known", messages near 552), `AGENTS.md` (the rule "a remote
   host is only read" becomes: reads and four fixed steps, only on the host picked, a
   change keeps its host; the connection may outlive the panel for one change; the
   `RemoteHost.qml` row in Layout).
   → verify by `nix flake check` (docs-sync, tests), reading it once in full
   Deps: 4
   Traps: a check named in AGENTS.md must exist in `flake.nix`; host names only
   workshop and attic.
6. Connection checks: the real view offscreen, real `ssh`, throwaway `sshd`s on
   127.0.0.1 with their own keys, and a stand-in `nixarchy-vm` that logs each call.
   - Every key and button on a remote disposable and a permanent row: the log holds
     only table commands. The local command log gains nothing.
   - `t1` here, on workshop and on attic. Switch host with a delete question open, with
     the form open, and between `stop` and `rm`: each log holds only its own commands;
     the stale question and form send nothing.
   - Both surfaces open: one switches host while the other asks.
   - Slow `run`, then close the panel; then switch host: it ends with exit 0, and no
     socket and no ssh process is left. Picked again meanwhile: no second login.
   - Kill the test connection during `stop`, `run` and between chain steps: "not
     known", one command in the log, the lock free again.
   - `stop` that fails, `rm` that refuses: the chain ends, `rm` not sent after a failed
     `stop`.
   - Linger no, and `busctl` missing: no `stop` and no `run` sent; delete still works.
   - Local change during a remote one, and the reverse: refused, the text names the host.
   - `X` on a hanging `stop`: ssh here ends, the text is right, the lock is free.
   - The same local key run before and after the change: identical command logs.
   → verify by each result above
   Deps: 4
   Traps: signal only the test servers' own process ids, from their pid file and
   `pgrep -P`, never by name; scripts under a minute; select rows by filter, not by
   position.
7. Live check on one real host the owner allowed (p620, razer or p510 in the note of
   2026-12-30; the one that is not this machine and is up), `AGENTS.md` "Verifying
   live". Tell the agent bus first.
   - Read `list --json` there before. Create `nmv-t1` (template `shell`) from the
     panel, start it, open its console, restart, stop, delete. After each, compare with
     `nixarchy-vm list --json` there.
   - After: the list there equals the one before; no connection left; hosts file,
     plugin link and `shell.json` here as before; bar healthy.
   → verify by the results above
   Deps: 6, and the diff review triaged
   Traps: never touch a VM not made here; the host's name goes in no commit, picture or
   issue; if lingering is off there, O8 is what gets checked and the owner is asked.

## Not proven before the merge

- Login shells other than `sh` and `bash`, and hardware security keys.

## Post-merge

1. Nothing here releases a version; that is the owner's call.

## Tests

`node tests/run.js` (276 today), `nix flake check`,
`nix flake check --all-systems --no-build`, `omarchy plugin validate` on a fresh clone.

## Rollback

Revert the merge. Nothing is stored that an older version cannot read. VMs made on a
remote host stay there; `nixarchy vm rm NAME` on that host removes them.

## Deviations

None yet.

## Evidence

## Review triage
