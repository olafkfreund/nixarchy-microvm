---
status: approved
issue: 59
intent: intent/2026-12-03-59-shares-secrets.md
---

# Spec: shares, secrets, restart and logs for every VM

Upstream facts used below are from olafkfreund/nixarchy `origin/main`, commit
`f5659a91`:

- `pkgs/microvm.nix`:
  - `create_vm` (`:333-372`) and `check_share_source` (`:279-299`);
  - `check_guest_path` (`:320-330`) and `secret_cmd` (`:196-207`);
  - `list_vms` (`:209-227`) and the help text (`:810-829`).
- `data/microvm-refused-shares.nix`.
- `modules/services/microvm.nix:272` (`readOnly`, default `true`).

## Design

### 1. The share token, one grammar for both kinds

- **The field's token is `host:guest`, `host:guest:ro` or `host:guest:rw`.**
  - `parseShares` (`Model.js:874`) returns `{source, mountPoint, readOnly}`.
  - A missing mode means read-only; `:ro` is accepted and dropped when written
    back, so the field shows `host:guest` for read-only.
- **Limits match upstream:**
  - at most 4 shares on a disposable VM (`:349`);
  - no limit on permanent ones, as the module sets none.
- **Guest refusals match upstream's `check_guest_path`, for both kinds.**
  - `isReservedGuest` (`Model.js:861`) grows to `/nix`, `/mnt/host`,
    `/mnt/.work`, `/mnt/.share`, `/proc`, `/sys`, `/dev`, `/run` and `/etc`.
  - A path counts if it is one of these, under one, or a parent of one. So
    `/` and `/mnt` are refused.
- **Host refusals match `check_share_source`**, as a new `REFUSED_SHARES`
  copied from `data/microvm-refused-shares.nix`:
  - home itself;
  - `~/.ssh`, `~/.gnupg`, `~/.config/op` and `~/.password-store`;
  - `/run/agenix`, `/etc/ssh` and `/root`;
  - the plugin's state directory.

  A source is refused if it equals one of these, is under one, or is a parent
  of one. The overlap is lexical. Upstream also resolves symlinks, so the form
  can miss one that upstream refuses, and the error then shows in the build
  log. The whole-home warning (`Model.js:1027`) becomes this error.
- **A Node test pins `REFUSED_SHARES`** against a copy of the upstream file
  checked into `tests/fixtures/microvm-refused-shares.nix`, with its upstream
  commit named in the test. Drift is caught by a reviewer when updating the
  fixture, not by CI. This is the intent's decision 2.

### 2. Permanent shares: `readOnly` in the snippet grammar

- **`machineSnippet`** (`Model.js:1072`) writes a read-only share exactly as
  today, `{ source = …; mountPoint = …; tag = …; }`, and a read-write share as
  `{ source = …; mountPoint = …; tag = …; readOnly = false; }`.
- **`SNIPPET_RE` and `SHARE_RE`** (`Model.js:1102-1108`) accept an optional
  `readOnly = (true|false); ` before the closing brace.
  - `true` reads as read-only and is not written back.
  - `parse(emit(f)) == f` holds, because the emitter never writes `true`.
  - Old lines keep parsing and read as read-only, which is what nixarchy#2025
    made them.
- **`parseMachineSnippet`** returns shares in the field's token form, `:rw`
  where it applies.

### 3. Disposable shares

- **The Shares field** (`FORM_FIELDS`, `Model.js:1173`) loses `permanent:
  true`.
  - For a disposable VM it is `create: true`, because upstream has no verb to
    change shares later.
  - It is shown only when the feature flag `shares` is on.
- **`createVmArgv(name, template, templates, shares)`** appends
  `--share <source>:<mountPoint>:<ro|rw>` per share, always with an explicit
  mode. It returns null when `parseShares` fails, so nothing runs.
- **`parseVmList`** keeps `shares` (`{host, guest, mode}`, each re-checked:
  absolute paths, mode `ro` or `rw`) and `secrets` (names matching
  `^[A-Za-z_][A-Za-z0-9_]*$`).
  - `disposableRows` copies them onto the row as the token string and a names
    array.
  - Anything that fails a check is dropped, not shown.
- **The disposable name limit becomes 40**, as upstream's `create_vm` enforces
  (`:342`). Today the form allows 64 (`isVmName`), and upstream then refuses.

### 4. Read-write from the agent or a preset

`applyAgentReply` keeps filling shares, but rewrites each token to its
read-only form. If it changed any token, the form shows a note: "Shares from
the agent or a preset are read-only; add :rw yourself". `:rw` is only ever
typed by the user, which is the intent's decision 1.

`schema.json` describes the field as `host:guest` only, and `schema-fields`
still passes. The review screen marks a `:rw` share with the warning glyph and
"the guest can change these host files".

### 5. Secrets

- **The feature flag `secrets`** is on when the help text has
  `vm secret import`.
- **The row and the card** show the names in `row.secrets`, as `🔑 NAME, NAME`
  truncated with the existing elide. Values are never read.
- **A new key `t` on a disposable VM** opens a secrets mode. It's free in
  every group; `k` is taken by Move. The mode reuses the form drawing with
  three fields:
  - **Name:** `^[A-Za-z_][A-Za-z0-9_]*$`, as upstream checks.
  - **Source:** a three-way switch for 1Password, file or typed.
  - **Reference:** the 1Password field reference, or the absolute path of an
    agenix file. It is hidden for "typed".
- **Enter runs it:**
  - 1Password and file run, under the lock, one of:
    - `["nixarchy-vm","secret","import",vm,name,"--op",ref]`
    - `["nixarchy-vm","secret","import",vm,name,"--agenix",path]`

    The reference is a pointer, not the value. The value never enters the
    plugin's memory, because upstream reads it.
  - Typed opens a terminal with `tui("secret", ["nixarchy-vm","secret",
    "import",vm,name,"--stdin"])`, outside the lock like the console. The user
    types the value there. This is the intent's decision 4.
- **`C` in the secrets mode clears them**, through the existing yes/no question
  and then `["nixarchy-vm","secret","clear",vm]` under the lock.
- **What the log shows:** the action Process's output goes to the build log
  only on failure, and the argv holds no value. The `secret` reply is never
  copied anywhere else.

### 6. Restart and logs for disposable VMs

- **`actionsFor`** (`Model.js:1436`) adds `restart` (`r`) for a running
  disposable VM, and `logs` (`l`) for any disposable VM with a state
  directory.
- **Restart is a chain on the existing step machine:** stop, wait until the
  list says stopped, then `run --detach` with the build log streamed.
  - `continueAfter` and `removeWaitStep` take the wait step's `then`
    (`"rm"` or `"stream"`). Today `"rm"` is implied.
  - The 90 s deadline and `abandonMessage` name the action: "did not stop
    within 90 s; it was not restarted".
- **`logsArgv(row)`** picks `journalctl --user -u nixarchy-vm-<name>` for a
  disposable VM and keeps today's line for a permanent one.
- **`SHORTCUTS`** lose "(permanent)" on `r` and `l`, and gain `t`.

### 7. Detection

`upstreamVerdict` is unchanged: shares and secrets are optional extras, not
requirements. A new `Model.upstreamFeatures(helpText)` returns
`{shares, secrets}` and goes into `featureState`. With both off, the plugin
behaves exactly as today:

- no disposable Shares field;
- no `t`;
- permanent shares still written without `readOnly`.

## Alternatives rejected

- **Reading the refusal list at runtime from upstream.** It needs a new
  upstream verb or JSON field. Upstream refuses anyway, so the copy only
  improves the error message.
- **A per-share read-only switch widget.** The field is one text line today.
  A `:rw` suffix keeps it one line, matches upstream's CLI syntax, and fits
  the snippet's `parse(emit(f))` test. A switch per row would need a list
  widget the form doesn't have.
- **Letting a preset ask for `:rw` behind a flag.** Rejected by decision 1.
- **Importing a secret's value through a plugin text field.** The value would
  sit in a QML property and could reach a log; rejected by the constraints.
- **Restart as `stop` then `run` with no wait.** `stop` returns before the VM
  is down (the ai-mirror skill notes this), so `run` would hit the
  double-start lock.

## Risks

- **Existing permanent read-write users.** A user who needed write access
  lost it with nixarchy#2025. This change gives them the `:rw` way back, but
  nothing tells them on its own. Mitigation: `docs/usage.md` gets a line (the
  intent's decision 3) and the README's Safety section explains it.
- **The lexical refusal misses a symlink.** An example is `~/link` pointing at
  `~/.ssh`. Upstream still refuses it at create, and the error shows in the
  streamed log.
- **Restart on a VM that never stops** holds the lock for up to 90 s. That is
  the same bound as delete, with `X` offered after 60 s.
- **Shells:** the desktop and the laptop run the plugin. Nothing here needs root, a
  rebuild or a shell restart beyond a normal plugin update.

## Verification

- `node tests/run.js`, with new tests:
  - Share tokens:
    - `parseShares` modes, defaults, and the 4-share limit for disposable VMs.
    - Guest refusals (`/mnt`, `/etc/x`, `/`) and host refusals (home,
      `~/.ssh/x`, `/`, the state directory).
  - Permanent snippet:
    - `machineSnippet` writes `readOnly = false;` for `:rw` only;
      `parse(emit(f)) == f` for mixed modes.
    - An old line with no `readOnly` reads as read-only, and a hand-written
      `readOnly = true;` reads too.
  - Disposable create and list:
    - `createVmArgv` carries `--share …:ro|rw`.
    - `parseVmList` keeps checked shares and secrets and drops bad ones.
  - The agent and presets: `applyAgentReply` turns `:rw` into read-only and
    sets the note; a preset does the same.
  - Secrets: the argv for each source; that no argv contains a value; and the
    name rule.
  - Restart and logs:
    - `continueAfter` with `then: "stream"`, and its timeout message.
    - `actionsFor` offers `r` and `l` on disposable rows only when they apply.
  - `upstreamFeatures` on old and new help text.
  - `REFUSED_SHARES` equals the fixture.
- `nix flake check`, `nix build` and `omarchy plugin validate`.
- **Live, by AGENTS.md "Verifying live", on the desktop:**
  - `t1` with `~/tmp/share-test:/work` read-only: a write in the guest
    doesn't reach the host.
  - `t2` with `:rw`: the write reaches the host.
  - The form refuses `~` and `~/.ssh`.
  - `r` on `t1` restarts it with the build log shown, and `l` opens its
    journal.
  - `t` imports a `--stdin` secret in the terminal; the name appears on the
    row; `C` clears it.
  - A permanent `p1` line with `:rw` reviews as `readOnly = false;`. It is
    removed afterwards without `nixarchy-apply`.
  - The bar is healthy afterwards.
