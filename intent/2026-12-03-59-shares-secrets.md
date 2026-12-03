---
status: draft
issue: 59
author: olafkfreund
---

# Intent: shares, secrets, restart and logs for every VM

Closes part of #59. This is item 1 of the roadmap "what others do better"
(2026-12-03): catch the plugin up with what upstream nixarchy already ships.

Agent forwarding (nixarchy#2027) and agent-owned VMs (nixarchy#2029) are still
designs upstream. They stay in #59 for later and are not part of this intent.

## Problem

Upstream `nixarchy vm` gained shares and secrets, but the plugin cannot reach
either of them. On `origin/main` of olafkfreund/nixarchy:

- **Disposable shares.** `create <name> --share host:guest[:ro|:rw]`
  (nixarchy#2024) is read-only by default, with guest writes going to a tmpfs
  overlay.
  - It refuses `~`, `~/.ssh`, `~/.gnupg`, `~/.config/op`, `~/.password-store`,
    `/run/agenix`, `/etc/ssh` and `/root` (`data/microvm-refused-shares.nix`).
  - `list --json` reports each VM's `shares` as `{host, guest, mode}`.
- **Permanent shares.** These gained `readOnly`, which defaults to `true`
  (nixarchy#2025, `modules/services/microvm.nix:272`).
- **Secrets.** `secret import VM NAME (--stdin | --op FIELD | --agenix PATH)`,
  `secret list VM` and `secret clear VM` scope a credential to one disposable
  guest (nixarchy#2026). `list --json` reports the names under `secrets`.

What is wrong in the plugin today:

1. **Disposable VMs cannot get a share.** The Shares field is permanent-only
   (`Model.js:1173`). The create argv has no `--share`.
2. **Permanent shares changed meaning under the plugin.**
   - `machineSnippet` writes `{ source; mountPoint; tag; }` with no `readOnly`
     (`Model.js:1086`).
   - Since nixarchy#2025, every share the plugin wrote is read-only after the
     next apply. Nothing in the form says so.
   - There is no way to ask for a read-write share.
   - A line the user edits to add `readOnly` no longer parses
     (`Model.js:1104-1108`), so it turns read-only in the list.
3. **The home-directory check is a warning, and nothing else is checked.**
   - The whole-home case only warns (`Model.js:1027`).
   - Upstream refuses it, and the paths listed above, at create time. The
     plugin would show a form that then fails in a terminal.
4. **Secrets are invisible.** The plugin cannot list, import or clear a VM's
   credentials. A user doesn't know which VMs hold secrets.
5. **`r` and `l` are permanent-only** (`Model.js:42-43`, `1357`, `1450`).
   - A disposable VM can't be restarted in one key.
   - Its journal (`nixarchy-vm-<name>` user unit) can't be opened from the
     plugin.

## Proposed outcome

- **Shares on both kinds**, entered as `host:guest[:ro|:rw]`, each read-only
  unless it says `:rw`.
  - The review screen marks read-write shares.
  - Disposable: passed as `--share` on create.
  - Permanent: written with `readOnly = false;` only for `:rw`.
  - The snippet grammar reads and writes both forms, and `parse(emit(f)) == f`
    still holds.
  - Lines the plugin wrote before this change still parse, and now show as
    read-only, which is what they are.
- **The same refusals as upstream, in the form, before anything runs.** These
  are the paths in `microvm-refused-shares.nix`. They are a field error, not a
  warning.
- **Secret names on the row and in the overview card.** Values are never
  read, shown or stored by the plugin.
  - On a disposable VM, one key opens a small secrets mode: import a name from
    1Password (`--op`) or a file (`--agenix`), or clear them all.
  - Import from stdin is left to the terminal, because the plugin must not hold
    the value.
- **`r` restarts and `l` follows the journal for disposable VMs too.**
  - Restart is stop then start under the one mutation lock.
  - Logs are `journalctl --user -u nixarchy-vm-<name>`.
- **Detected, not assumed.**
  - Shares and secrets appear only when `nixarchy vm --help` shows `--share`
    and `secret`, through the existing upstream probe.
  - An older host keeps today's behaviour, with one line saying what to
    update.
- **Docs:** the README key table and the Safety section, and `docs/usage.md`,
  say what a share protects (read-only with an overlay), what it does not
  (`:rw`), and that secret values never pass through the plugin.

## Affected

- Files:
  - `Model.js`: form fields, the snippet grammar, argv, validation, the list
    parse and the upstream probe;
  - `MicrovmView.qml`, `CreateForm.qml` and `VmList.qml`: the share field per
    kind, secret names, and the secrets mode;
  - `MicrovmState.qml`: the probe, and restart as two steps;
  - `schema.json` and `AGENT_FIELDS`, if shares become agent-settable for
    disposable VMs;
  - tests, the README and `docs/usage.md`.
- Users of permanent VMs with shares written by the plugin, whose shares
  became read-only with nixarchy#2025.
- Nothing upstream changes.

## Constraints

- **Argv only.**
  - Every write still goes through `nixarchy-vm` or nixarchy.pkg's writers.
  - A secret value never enters a QML property, a log line, the agent prompt
    or the clipboard.
- **The plugin's refusal list must not drift from upstream's.** A test or a
  check must pin it to `data/microvm-refused-shares.nix`, or the plugin reads
  the list at runtime.
- **The agent and presets stay data only.** `applyAgentReply` may fill shares,
  but never `:rw` without the user seeing it on review. Secrets are never
  agent-settable.
- **One mutation at a time.** Restart and secret changes take the lock.

## Open questions

1. **Read-write from an agent or preset.** Should the agent or a preset be able
   to ask for `:rw`? Or is `:rw` always the user's own edit in the form? I
   recommend the user's own edit.
2. **The refusal list.** Copy it with a check against upstream, or read it at
   runtime, for example from `nixarchy vm` help or JSON, which would need a
   small upstream change?
3. **A note for upgraded permanent VMs.** Should the list mark permanent VMs
   whose shares turned read-only with nixarchy#2025, or is a line in the docs
   enough?
4. **Stdin import.** Is a "copy the command" action (`y` on the secrets mode)
   enough for importing from stdin, or should the plugin open a terminal
   running `nixarchy vm secret import VM NAME --stdin`?
