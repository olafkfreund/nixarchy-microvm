---
status: approved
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
  `run --detach [--no-ssh-agent --no-gpg-agent] NAME`, `stop NAME`, `rm NAME`. Only
  NAME and T vary. All go through `remoteArgv`. Limits: 90 s, `stop` 200 s, `run` none.
- No start on a host whose help names an agent lane that cannot be turned off.
- Two new reads: `templates` (once a login) and `linger` (each poll, `busctl`).
- Restart is `stop` then `run`; delete of a running VM is `stop` then `rm`. The far
  `stop` returns 0 only when the VM is down, and `run` and `rm` refuse a running one.
  No remote wait loop.
- A **target** is a value, `{host, pick}`, `{host: "", pick: 0}` for this machine.
  `MicrovmState.opTarget` is the target of the running change; the `RemoteHost` object is
  held with it. Every step of a chain uses it. The lock stays one for all hosts, and
  covers what this panel sent.
- A question and the create form, local ones too, carry their target. It must still be
  on screen at yes, with a good list for a host; else nothing is sent, here or there.
- The question fixes the chain: a changed state, template or owner means asking again.
- The change ends once, after the last command exited or failed to start. A held
  connection closes then, if it is not on screen. Picking that host again takes the
  same object back. It cannot be turned off meanwhile.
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
     lanes, created}. `create`: `isVmName(name, "disposable")`, `isTemplate`, not in
     `vms`. Others: `isReportedName` and in `vms`; `run` with `created: true` skips the
     list, since it is only reached through that create's exit 0. Unknown step or bad value: null.
   - `remoteArgv` (2095): mode `step`, as `read` (shared socket only,
     `ProxyCommand=false`), with `timeout 90` (`stop` 200), or no `timeout` for `run`.
   - `laneFlags(help)`: every `--X-agent` in the help needs `--no-X-agent` and a known X;
     returns the flags, or null, which refuses `run`. No lane named: no flags.
   - `remoteChain(verb, row or form, state)` → the list of step names, or null.
   - `remoteStepFailure({verb, name, host, code, stdout, stderr})`: the "not known"
     text for 255 and 124, else what `processFailure` (3176) says. VM and host are always
     in it, also when stderr names neither.
   → verify by `node tests/run.js`: each command exactly; names with quotes, `-x`,
   spaces, newlines, or not in the list refused; no output of any step contains
   `--force`, `--share`, `--ssh-agent`, `secret`; round trip through sh and bash as at
   remote.test.js:110; `laneFlags` on both lanes, none, a lane without its `--no-`, an
   unknown lane; create then run from a name absent from the list
   Deps: none
   Traps: `isReportedName` also accepts old names; `oldStyleName` rows stay without
   actions (2334).
2. `Model.js`: offers, questions and the form (D4, D5, D6).
   - `REMOTE_VERBS` (2330) and the filter (2369): console and logs for all, plus the
     five for disposable rows. `remoteState` (2189) gains `live` (phase ready, a list
     was read, the last list read succeeded), `linger`, `lanes`, `mutating`. Not live: console, logs, copy. Linger not "yes": also without
     start, startConsole, restart.
   - `hiddenReason` (2478 on): not connected, lingering off, could not check, not yet.
   - `changesSomething` (2184): `c`, `s`, `r`, `x` leave the refused set on a
     disposable row; on a permanent one the reason comes from `hiddenReason`.
   - `listActions` (2466): `create` for a live remote; all others stay off.
   - `sameTarget(a, b)`; `sameVm(asked, now)`: runtime, template, owner.
   - `remoteQuestion(verb, row, host)`; `hostTail(host, shown)` gives " on HOST",
     " on this machine" or "".
   - The form: `visibleFields` (1580) with `remote: true` leaves name, template and
     start now, no kind choice. `validateForm` (1358): permanent, shares or editing are
     errors on a remote. `startNow` starts false when linger is not "yes", cannot be
     toggled on, and its hint says why.
   → verify by `node tests/run.js`; the tests at remote.test.js:249, 264 and 313 (the key set) are
   rewritten to the new lists, every other existing test passes unchanged
   Deps: 1
   Traps: a new verb must not reach a remote row by default: the list stays an
   allow-list.
3. `RemoteHost.qml`, `MicrovmState.qml` (D3, D7).
   - `RemoteHost`: `templates`, `linger`, reads for both; `templates` asked after
     `help`. `property bool held`; `leave()` while held sets `leaveDue` and stops the
     reads; `unhold()` leaves if due and not on screen again.
   - `MicrovmState`: `target` (what is on screen, from `picks`), `opTarget`, `opRemote`.
     `change(target, verb, asked)`: `sameTarget` with the screen first, for local and
     remote alike, then the local path of today or the remote one. Remote: live, row in
     its list, `sameVm`, verb still offered, not mutating; builds **all** argvs of the
     chain; sets `opTarget`, holds; then the queue of today. A start or restart ends in
     `next` {kind: "stream", argv}; the argv is the one built, not `runDetachArgv`.
   - `run` (519) takes the upstream verdict of the target. `advance` (708) and
     `beginStream` (678) take the ready argv.
   - Release: `settleOp()` runs after every exit, failed launch and give-up. It clears
     `opTarget` and releases the hold only if neither process runs, `next` is null, the
     queue is empty and no continuation is scheduled. Never from `abandon` itself while
     a child still runs.
   - Failed launch: tried on 2026-12-31, a `Process` that cannot start gives
     `runningChanged` and no `exited`. For a remote change both processes note a launch
     and, when `running` falls without `exited`, end the operation as "did not start".
     This covers a single command, the last one and the stream, which `queueWatchdog`
     does not.
   - `X` on a remote change: also on the stream, after the same minute; TERM, then the
     existing kill timer. A local stream keeps having no `X`.
   - Failures use `remoteStepFailure` when the target is a host; `offerForce` and
     `notifyEvent` are skipped.
   - `consoleAfter` (621): for a host, a target built at the start for that host and VM
     by the builder under `remoteConsoleTarget` (2140), since that one asks for a row
     that already runs.
   - `showHost` (317): a pick of the held host takes the object back. `setHostOn`
     (334) refuses to turn it off. `refreshNow` (444) does not replace a held object.
   - `start`, `stop`, `restart`, `remove`, `submit` go through `change`;
     all other callers of `localOnly()` (351) keep it.
   - `streamHost`, set with `streamTitle`, stays after the end for `o`.
     `statusJson` gains `opRemote` (yes or no, never the name) and `held`.
   → verify by `node tests/run.js`, `nix flake check`, `qmllint`; behaviour in 6
   Deps: 1, 2
   Traps: `Process` drops a new command while running; a late `Qt.callLater` belongs to
   an older operation (`opSeq`); `queue` empties before the last exit; the local path
   must not read `opTarget`, except for the check that the screen is still the same.
4. `MicrovmView.qml`, `CreateForm.qml`, `ShortcutSheet.qml` (D3, D5, D6).
   - `dispatch` (371): on a remote row, stop, restart and remove go through `ask` (564)
     with the captured target; start and startConsole directly.
     The local delete question (575) carries its target too, and `onDeleteRequested`
     (772-783) goes the same way instead of refusing.
   - `keyAtCursor` (391): when a remote row does not offer the verb, show
     `hiddenReason`, for `s`, `r`, `x`, Enter and Delete.
   - `openForm` (262): on a live remote with templates, `createForm.start` gets the
     remote's rows, templates and features, bound to the captured target, not to the
     screen (924-927), and the title "New VM on HOST" (94). Name suggestions (107, 175)
     use the form's rows, not the local ones. Submit passes the target. A deferred `formRequest`, a preset and
     `i` stay local only.
   - Key guard (663): only what is still refused. The log's own title (1453), the footer
     (1645), the progress line (1696) and `busyText` (state 498, both forms) use
     `hostTail`. `X` and its button (687, 1679, 1697) show on any host while
     a change can be given up. `pendingKey` (1469) only when `opTarget` is on screen.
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
   - Leave and pick the same host again, go back to this machine, and the reverse, each
     with a question and with a form open: nothing is sent, here or there.
   - A VM that starts, stops, or changes template while its delete question is open: asked
     again. First list fails; a good list, then a malformed one: no change offered.
   - Both surfaces open: one switches host while the other asks.
   - Slow `run`, then close the panel; then switch host: it ends with exit 0, and no
     socket and no ssh process is left. Picked again meanwhile: no second login.
   - Kill the test connection during `stop`, `run` and between chain steps: "not
     known", one command in the log, the lock free again.
   - Freeze the test server (SIGSTOP) during `run`, socket open: it ends by the keep-alive;
     the time is written down. A hung `run` on a server that answers: only `X` ends it.
   - `ssh` missing from PATH at a single command, a last step and a stream: "did not
     start", lock and connection free.
   - `stop` that fails, `rm` that refuses: the chain ends, `rm` not sent after a failed
     `stop`.
   - Linger no, and `busctl` missing: a refused start or restart sends
     nothing; stop and delete still work. Each refused key's text is read back.
   - A finished log opened again, and an error naming neither VM nor host: both named.
   - Local change during a remote one, and the reverse: refused, the text names the host.
   - `X` on a hanging `stop` and a hanging `run`: ssh here ends, the text is right, the lock is free.
   - The same local key run before and after the change: identical command logs.
   → verify by each result above
   Deps: 4
   Traps: signal only the test servers' own process ids, from their pid file and
   `pgrep -P`, never by name; scripts under a minute, with the
   one-minute `X` timer shortened in the copy under test; select rows by filter, not by
   position.
7. Live check on one real host the owner allowed,
   one that is not this machine and is up, `AGENTS.md` "Verifying
   live". Tell the agent bus first.
   - Read `list --json` there before. Create `nmv-t1` (template `shell`) from the
     panel, start it, open its console, restart, stop, delete. After each, compare with
     `nixarchy-vm list --json` there.
   - After: the list there equals the one before; no connection left; hosts file,
     plugin link and `shell.json` here as before; bar healthy.
   → verify by the results above
   Deps: 6, and the diff review triaged
   Traps: never touch a VM not made here; the host's name goes in no commit, picture or
   issue; if lingering is off there, O1 and O2 are not proven: ask the owner to turn it
   on or name another host, never turn it on.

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

- Step 3: a remote change does not go through the local `queue`, `next`,
  `actionProcess` and `streamProcess`. `RemoteHost.qml` runs its ready commands one
  after the other, and `MicrovmState` counts it in the shared lock (`opRemote`).
  Smaller, and the local path is not touched (O10). So `settleOp`, the changes to
  `run`, `advance` and `beginStream`, and the failed-launch rule for the local
  processes fall away; `RemoteHost.endStep` is the one place a change ends. The local
  delete question needs no target: `localOnly()` already refuses it when a host is on
  screen.
- Step 7 named the owner's hosts, against the intent; the names were taken out after
  approval. Nothing else in the step changed.

## Evidence

- 1: `node tests/run.js` → 287 passed, 0 failed
- 1 red: `node tests/run.js` with the Model.js of b618ecc → 276 passed, 11 failed
- 3: `node tests/run.js` → 295 passed, 0 failed
- 3 red: as 6 red
- 4: `nix flake check` → all checks passed
- 5: `nix flake check` → all checks passed, docs read in full
- 6: offscreen view, real ssh, two throwaway sshd on 127.0.0.1, stand-in nixarchy-vm: refused keys, each change and question, create → all passed, delete after a fix to the stand-in's `rm`
- 6: wrong host (other host, this machine, picked again, other surface, form, changed VM, between `stop` and `rm`) → nothing sent each time, all passed
- 6: closing, switching, picking again, turning off, `X` → 16 of 16; no socket and no ssh left
- 6: connection cut in `stop` and `run`, failed `stop`, frozen server → 14 of 14; the frozen server ended after 13 s
- 6: lingering off or unknown, agent lanes, bad list, both lock directions → 20 of 20
- 6: switching or closing between `stop` and the next step, `ssh` missing → 6 of 6
- 6 red: `s`, `r`, `c`, `x` on a remote row with the code of c38bebf → "Not on a remote host yet", nothing sent
- 6 again after the diff review: the same groups on the fixed code → 16, 14, 20 and 6 passed (one expected text updated to the new wording), plus 9 of 9 for the fixes
- 7: live on one real host the owner allowed, lingering on, no VMs before: create and start (built in 29 s with the panel closed; the connection closed by itself), console in a window named after VM and host, restart, stop, delete, each compared with that host's own list → all as asked; its list empty again, plugin link, `shell.json`, `apps.nix` and local VMs here as before, bar healthy
- 7: not tried live: `X` in the log of a remote start, the bar popup
- 7: found and fixed: the form for another host spoke of AI assist (`CreateForm.qml`)
- O10: the same local start, stop, restart, delete and create on c38bebf and here → identical command logs and titles
- 2: `node tests/run.js` → 294 passed, 0 failed

## Review triage

- codex r1: 11 findings
- codex r1 F1 [blocker] a confirmed delete can reach a replaced VM, or gain a stop => fixed (spec D2, step 3 `sameVm`; the moment between `stop` and `rm` is an accepted risk in the spec, the CLI has no instance id)
- codex r1 F2 [blocker] an expired remote target can read as local => fixed (spec D3, targets are values)
- codex r1 F3 [blocker] create-and-start fails its own list check => fixed (spec D1, step 1 `created`)
- codex r1 F4 [blocker] no complete release rule for lock and connection => fixed (step 3 `settleOp`, failed launch, `X` on a remote stream)
- codex r1 F5 the lock cannot cover what still runs there => fixed (spec D3 says what it covers)
- codex r1 F6 "list is good" undefined => fixed (step 2 `live`)
- codex r1 F7 missing negative flags do not prove forwarding off => fixed (spec D1, step 1 `laneFlags`)
- codex r1 F8 keep-alive not exercised => fixed (step 6, frozen server and hung command)
- codex r1 F9 Delete and refused keys say nothing => fixed (step 4)
- codex r1 F10 console after start, and form defaults => fixed (steps 2 to 4)
- codex r1 F11 log title, busy text, timers, a third old test => fixed (steps 1, 2, 4, 6)
- codex-diff r1: 11 findings
- codex-diff r1 F1 [blocker] an old question is valid again after its host is left and picked again => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F2 [blocker] the lane check misses multi-word lanes and accepts longer options => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F3 a closed remote form leaks into the next local one => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F4 a deferred local create can open on a remote host => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F5 reads go on for a host that was left => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F6 `X` does nothing in the log of a remote start => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F7 a malformed template list is kept for the visit => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F8 a failed start hides the host's error => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F9 the hosts pane still says nothing can be changed => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F10 reads counted twice after picking a held host again => fixed (the commit "fix: findings of the Codex diff review (#80)")
- codex-diff r1 F11 `held` missing from the status => fixed (the commit "fix: findings of the Codex diff review (#80)")
