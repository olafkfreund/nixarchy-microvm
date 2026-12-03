---
status: approved
issue: 59
spec: spec/2026-12-03-59-shares-secrets.md
coders:
  1: codex   # small, tricky pure logic: share token modes, refusal overlap, limits, with tests
  2: codex   # snippet grammar: optional readOnly, parse(emit(f)) == f must keep holding
  3: coder   # disposable create/list/rows/features in Model.js plus the form field wiring
  6: coder   # QML drawing: share and secret names on rows and cards, the :rw mark, the field per kind
  7: coder   # README, docs/usage.md, AGENTS.md
reviewers:
  - codex    # plan reviewer (agent-team): a read of this draft against the spec and the code
  - agy      # diff reviewer: a provider other than the implementers (Codex and Claude)
tiers:
  1: standard  # local new logic with tests; refusal is a backstop, upstream still refuses
  2: standard  # grammar change with an existing round-trip test
  3: standard  # routine wiring across Model.js and the form, with tests
  4: heavy     # concurrency: the one mutation lock and the chained step machine
  5: heavy     # secrets: no value may enter the plugin, a log or the clipboard
  6: standard  # routine QML; no logic beyond reading row fields
  7: light     # docs only, three files
---

# Plan: shares, secrets, restart and logs for every VM

**Branch:** `feat/59-shares-secrets`, from `origin/main` `60456c6`. Line
numbers were read on this branch.

**Upstream source:** olafkfreund/nixarchy `origin/main` `f5659a91`. Upstream
does all of the following, and the plugin only reaches it:

- `create <name> [--template t] [--share host:guest[:ro|:rw]]`, with at most 4
  shares (`pkgs/microvm.nix:349`), a missing mode meaning `ro`, and names at
  most 40 characters (`:342`).
- Host refusals (`check_share_source`, `:279-299`) from
  `data/microvm-refused-shares.nix`:
  - home exactly;
  - an overlap either way with `~/.ssh`, `~/.gnupg`, `~/.config/op`,
    `~/.password-store`, `/run/agenix`, `/etc/ssh`, `/root` or the state
    directory.
- Guest refusals (`check_guest_path`, `:320-330`): an overlap either way with
  `/nix`, `/mnt/host`, `/mnt/.work`, `/mnt/.share`, `/proc`, `/sys`, `/dev`,
  `/run` or `/etc`.
- `secret import VM NAME (--stdin | --op FIELD | --agenix PATH)`,
  `secret list VM` and `secret clear VM`, with NAME matching
  `^[A-Za-z_][A-Za-z0-9_]*$` (`:196-207`).
- `list --json` adds `shares: [{host, guest, mode}]` and
  `secrets: [names]` (`:209-227`).
- Permanent `shares.*.readOnly`, defaulting to `true`
  (`modules/services/microvm.nix:272`).

## Decisions carried from the intent and the spec

1. **One share token for both kinds:** `host:guest`, `host:guest:ro` or
   `host:guest:rw`. Missing means read-only, and `:ro` is dropped when written
   back.
2. **Refusals match upstream** for host and guest paths, by lexical overlap.
   They are a field error, and the whole-home warning goes. The list is copied
   into `Model.js`, and a test pins it to a fixture copy of upstream's file.
3. **A permanent read-write share writes `readOnly = false;`.**
   - Read-only shares are written exactly as today.
   - The parser accepts an optional `readOnly = true|false;`.
   - Old lines read as read-only.
4. **`:rw` is only ever the user's own edit.**
   - **Deviation from spec section 4**, found while planning: `applyAgentReply`
     takes shares as `{source, mountPoint}` objects (`Model.js:1937-1946`),
     which cannot carry a mode, so an agent or preset share is already
     read-only.
   - A source that smuggles `:rw` produces a three-colon token, which
     `parseShares` refuses.
   - So no rewrite and no note are added; a test pins this instead. The spec
     gets a dated note in the same commit as step 3.
5. **Secrets are reached only through upstream.**
   - 1Password and file imports pass a reference, not a value.
   - "Typed" opens a terminal running `--stdin`.
   - The plugin never holds a value.
6. **Restart for disposable VMs is stop, wait, then a streamed run,** on the
   existing wait step, with the 90 s limit. `l` follows the user journal.
7. **Detected, not assumed.** `upstreamFeatures(help)` returns
   `{shares, secrets}`. With both off, the plugin behaves exactly as today.
8. **The disposable name limit becomes 40.**

## Steps

One commit per step, citing it as `(#59, step N)`.

### 1. Share tokens and refusals

**Files:** `Model.js:860-892` (`isReservedGuest`, `parseShares`) and
`Model.js:780` (`isVmName`).

- `parseShares(value, hostHome, kind, stateDir)` returns
  `{shares: [{source, mountPoint, readOnly}]}` or `{error}`:
  - 2 or 3 colon parts;
  - the mode is `ro` or `rw`;
  - at most 4 when `kind === "disposable"`.
- `REFUSED_SHARES = {home: [...], absolute: [...]}` is copied verbatim from
  upstream.
- `refusedShare(source, hostHome, stateDir)` returns the error text, or `""`.
  Its messages follow upstream's: "share source is your home directory" and
  "share source overlaps <path>".
- `isReservedGuest(path)` refuses the upstream guest list by overlap in
  either direction, so `/` and `/mnt` are refused too.
- `validateForm` (`:1022-1029`) drops the home warning and sets
  `errors.shares` from `parseShares`.
- It now runs for both kinds when the shares feature is on, or when the kind
  is permanent.
- `isVmName(name, "disposable")` caps at 40.

**Tests:** `tests/model/form.test.js` (new cases) and a new
`tests/model/shares.test.js`:

- modes, the 4-share limit and a three-colon token;
- the overlap cases (`~`, `~/.ssh/x`, `/`, `/home`, `<stateDir>/t1`, `/mnt`,
  `/etc/x`, `/srv/ok`);
- `REFUSED_SHARES` deep-equals the lists read from
  `tests/fixtures/microvm-refused-shares.nix` (a plain regex read of the two
  lists), with the upstream commit named in a comment.

**Check:** `node tests/run.js`.

**Traps:**
- Add the fixture to the deny-list side of `files-list` in `flake.nix`.
  `tests/` is likely already excluded; check `# check: files-list`.
- `parseShares` has other callers: grep, and pass `kind` and `stateDir`
  everywhere.
- No hex colours.

### 2. `readOnly` in the snippet grammar

**Files:** `Model.js:1072-1145` (`machineSnippet`, `SNIPPET_RE`, `SHARE_RE`,
`parseMachineSnippet`).

- The emitter appends ` readOnly = false;` before `}` only for read-write.
- Both regexes accept `(?: readOnly = (true|false);)?`.
- The parser returns tokens with `:rw` when `false`.
- The `nixSafe` list is unchanged, since no new string is written.

**Tests:** `tests/model/form.test.js` and `parsing.test.js`:

- `parse(emit(f)) == f` for mixed ro and rw;
- an old line with no `readOnly` reads as `host:guest`;
- `readOnly = true;` by hand reads as `host:guest`;
- anything else after `tag` still makes the line `managed-unsupported`.

**Check:** `node tests/run.js`.

**Trap:** `parseMachineLines` relies on `parseMachineSnippet` returning
`null` for lines it doesn't own. Keep that for every shape not listed.

### 3. Disposable shares, list fields and feature flags

**Files:**

- `Model.js`:
  - `parseVmList` (`:236`) and `disposableRows` (`:370`);
  - `baseRow` (`:349`), which gets `secrets: []`;
  - `createVmArgv` (`:1338`) and `submitArgvs` (`:1395-1420`);
  - `FORM_FIELDS` (`:1173`) and `visibleFields`;
  - a new `upstreamFeatures(helpText)`;
  - `formFromRow`, so a disposable row's shares are shown read-only on edit.
- `MicrovmState.qml:149` (`featureState`), which adds `shares` and `secrets`.

Changes:

- `parseVmList` keeps `shares` and `secrets`:
  - shares need a host that is a path, a guest that passes
    `normalizeGuestPath`, and a mode of `ro` or `rw`;
  - secret names must match the name rule;
  - anything else is dropped.
- `createVmArgv(name, template, templates, sharesValue, hostHome, stateDir)`
  appends `--share src:guest:ro|rw` per share. It returns `null` on a share
  error.
- The Shares field loses `permanent: true`. A new `disposableCreateOnly` flag
  hides it on a disposable edit, and the field hides when the shares feature
  is off.
- `spec/…59…` gets a dated note for decision 4.

**Tests:**

- `parsing.test.js`: the new `list --json` fields, good and bad.
- `commands.test.js`: create argv with 0, 1 and 4 shares.
- `agent.test.js`: decision 4 (`{source:"a:rw", mountPoint:"/x"}` gives a
  form error; preset shares carry no mode).
- `settings.test.js` or a new case: `upstreamFeatures` on old and new help
  text.

**Check:** `node tests/run.js`.

**Trap:** the `schema-fields` check: `schema.json` and `AGENT_FIELDS` must not
diverge. Neither changes here.

### 4. Restart and logs for disposable VMs

**Tier:** heavy, done by the manager.

**Files:**

- `Model.js`:
  - `removeWaitStep` (`:1752`), which returns `"done-waiting"`;
  - `continueAfter` (`:1539`), which maps that to `next.then`, either
    `"rm"` or `"stream"`;
  - `abandonMessage` (`:1563`) and the timeout message, keyed on `then`;
  - `actionsFor` (`:1436`), which adds `restart` (running disposable VMs)
    and `logs` (every disposable row);
  - `logsArgv(row)` (`:1357`), which uses `journalctl --user -u
    nixarchy-vm-<name>` for disposable VMs;
  - `SHORTCUTS` (`:42-43`).
- `MicrovmState.qml`:
  - `restart(row)` (`:374`): a disposable VM runs `[stopVmArgv]` with
    `{kind:"wait", then:"stream", …}`;
  - `remove` (`:380`) passes `then:"rm"`;
  - `advance` (`:438`) handles `do: "stream"` from a wait, and the 90 s
    deadline text (`:507`) uses `Model.abandonMessage`;
  - logs at `:567` pass the row.

**Tests:** `continuation.test.js`:

- `then:"stream"` leads to a stream, `then:"rm"` to rm, and a missing `then`
  defaults to rm;
- the timeout and abandon texts per `then`.

Plus `keys.test.js` and `rows.test.js` for `actionsFor`.

**Check:** `node tests/run.js`, then live: `r` on `t1`.

**Traps:**
- One mutation at a time: the restart holds the lock from stop to the end of
  the stream.
- "Nothing polls while closed": the wait reuses the existing 2 s wait timer,
  as delete does.

### 5. Secrets mode

**Tier:** heavy, done by the manager.

**Files:**

- `Model.js`:
  - `secretImportArgv(vm, name, source, ref)`, which returns null unless
    `vm` passes `isReportedName`, `name` matches the name rule, `source` is
    `op` with a ref matching `^op://[^\s]{1,512}$`, or `agenix` with an
    absolute `isHostPath`;
  - `secretStdinArgv(vm, name)`, as
    `tui("secret", [… "--stdin"])`;
  - `secretClearArgv(vm)`;
  - `actionsFor` adds `secrets` (`t`) on disposable rows when the secrets
    feature is on;
  - `SHORTCUTS` gains `t` and, in a Secrets group, `C`.
- `MicrovmView.qml`: a `secrets` mode next to `form`, `review` and `log`. It
  has three fields (name, source switch, reference) drawn with the
  `CreateForm` pieces. Enter submits, `C` asks then clears, Esc leaves.
- `MicrovmState.qml`:
  - `importSecret(row, name, source, ref)` runs under `run()`;
  - `typedSecret(row, name)` is `detach()`'d like the console;
  - `clearSecrets(row)` runs under `run()`.

**Tests:** a new `tests/model/secrets.test.js`:

- every argv and every refusal;
- no argv element equals a value-like input;
- a ref without `op://` is refused;
- `actionsFor` offers `t` only with the feature on.

**Check:** `node tests/run.js`, then live with a typed secret on `t1`.

**Traps:**
- No value is ever in a QML property. The reference field holds an `op://` or
  a path, never a token.
- `processFailure` must not echo the argv into `lastError` for secret verbs
  beyond the verb name. Check `Model.processFailure`, and add a case.
- `wl-copy` is never used here.

### 6. Drawing

**Files:**

- `VmList.qml`: row subtitle and overview card. They show
  `Model.sharesText(row)`, for example `⇄ ~/src→/work rw`, and
  `Model.secretsText(row)`, for example `🔑 GH_TOKEN`. Both are new one-line
  helpers in `Model.js`, with tests.
- `CreateForm.qml`: the Shares hint changes to
  `host:guest[:rw], space-separated; read-only unless :rw`.
- `MicrovmView.qml` review: each `:rw` share gets the warning glyph and "the
  guest can change these host files".

**Tests:** `overview.test.js` or `rows.test.js` for the two text helpers.

**Check:** `node tests/run.js`, `nix flake check`, then live.

**Traps:**
- No hardcoded colours (`colours` check): use the `Color.*` warning token.
- Text is laid out at its drawn size.
- Elide, don't wrap.

### 7. Docs

**Files:** `README.md`, `docs/usage.md` and `AGENTS.md`.

- **README:**
  - keys `r`, `l`, `t` and `C`;
  - the Shares field for both kinds;
  - Safety: read-only with an overlay, what `:rw` means, the refused paths,
    and secrets never passing through the plugin.
- **`docs/usage.md`:**
  - the upgrade note: shares written before nixarchy#2025 are now read-only,
    and `m` lets you add `:rw`;
  - the secrets walkthrough;
  - restart for disposable VMs.
- **`AGENTS.md`:** add a rule that a secret value never enters the plugin
  (by hand), and that the refusal list is pinned to the fixture.

**Check:** `nix flake check`. Its `docs-sync` check must pass if a
`(checked: …)` tag is added.

## Tests

Expected: all green.

```bash
node tests/run.js
nix flake check
nix flake check --all-systems --no-build
nix build && omarchy plugin validate "$(readlink -f result)"
```

Live on p620, by AGENTS.md "Verifying live" (install with the shell stopped).
Afterwards: `nixarchy vm rm t1 t2`, remove the test `p1` line with
`nixarchy-opt-remove`, and check the bar is healthy.

1. **Shares on disposable VMs:**
   - create `t1` with `~/tmp/share-ro:/work`, start it, and confirm a write in
     the guest doesn't reach the host;
   - create `t2` with `~/tmp/share-rw:/work:rw`, and confirm the write does
     reach the host.
2. **The form refuses** `~`, `~/.ssh`, `/` (as a guest path) and a fifth share.
3. **Restart and logs:** `r` on `t1` stops it and runs it again with the build
   log shown; `l` opens its user journal.
4. **Secrets:** `t` on `t1`:
   - Typed with `DEMO` opens a terminal; type a dummy value.
   - The row then shows `DEMO`.
   - `C` then yes clears it.
5. **Permanent read-write:** `c`, permanent `p1` with `~/tmp/share-rw:/w:rw`.
   The review shows `readOnly = false;`. Write it, then remove it without
   applying.
6. **Bar health:** the `pluginBarApiFor` count is 0, and `target omarchy.bar`
   is present.

## Rollback

- The work is code-only, on one branch, so revert the PR.
- Lines written in the meantime with `readOnly = false;` parse only with this
  version. After a revert they show as hand-edited (read-only in the plugin)
  but still build.
