# AGENTS.md

Instructions for any AI agent working in this repository: Claude Code, Codex, Copilot,
Gemini or others. `CLAUDE.md` and `.github/copilot-instructions.md` point here. This
file is the single source. When anything disagrees with it, this file wins.

## What this repository is

`nixarchy.microvm` is an [Omarchy](https://omarchy.org/) shell plugin written in
Quickshell QML. It manages the two kinds of NixOS MicroVM that
[nixarchy](https://olafkfreund.github.io/nixarchy/) has, in one list, through two
surfaces:

- **a bar widget**, whose popup sits under the glyph (`Panel.qml`);
- **a keyboard menu** (`Menu.qml`).

The two kinds:

- **disposable** VMs from `nixarchy vm` (state under
  `$XDG_STATE_HOME/nixarchy/microvm/<name>/`, no root, no rebuild);
- **permanent** machines declared as
  `programs.nixarchy.services.microvm.machines.<name>`, each a `microvm@<name>`
  system unit.

It lists both, and can start, stop, restart, open the console or logs, create, edit
and delete them. A permanent VM is written as one line into
`~/.config/nixarchy/apps.nix` through nixarchy.pkg's writers; applying is the user's
own `nixarchy-apply` in a terminal. Optional AI assist asks the default agent for a
form, never for an action.

`flake.nix` packages the plugin for NixOS and nixarchy. The user guide is
[`docs/usage.md`](docs/usage.md). The design is in `intent/`, `spec/` and `plan/`.

## Install, configure and use

For an agent asked to set the plugin up on somebody's machine, not to change it.
The full guide is [`docs/usage.md`](docs/usage.md); the keys and settings are in
[`README.md`](README.md). Say what you will change and get the owner's yes first:
installing edits their configuration and enabling writes `shell.json`.

1. **Check the host.** It needs nixarchy with the Omarchy shell.
   ```bash
   nixarchy-vm help | grep -e --detach        # nixarchy is new enough
   ls ~/.config/omarchy/plugins/nixarchy.pkg  # only for permanent VMs
   ```
2. **Install.** On NixOS, add the flake input and set
   `programs.nixarchy.plugins."nixarchy.microvm".src`, as in "Install on NixOS"
   of the guide, and let the owner rebuild. Without Nix:
   ```bash
   omarchy plugin add https://github.com/olafkfreund/nixarchy-microvm
   ```
3. **Enable it once.**
   ```bash
   omarchy plugin enable nixarchy.microvm
   ```
4. **Check it.** The menu opens and closes with the same command:
   ```bash
   omarchy-shell shell toggle nixarchy.microvm '{}'
   ```
5. **Configure, if asked.** All of it is optional:

   | What | Where |
   | --- | --- |
   | `refreshIntervalSec`, `showStopped`, `hideWhenEmpty`, `aiAssist`, `overviewByDefault`, `notify`, `showCount` | the bar widget's settings |
   | A key (`SUPER + ALT + V`) | the Home Manager module, or `microvm-binds.lua`; then one line in `~/.config/hypr/bindings.lua` |
   | A row in the Omarchy menu | `share/omarchy-menu.jsonc` |
   | Presets for the create form | `~/.config/nixarchy/microvm/presets/<label>.json` |
   | Other hosts to look at | a name in `~/.ssh/config`, then `h` and `space` in the plugin |
6. **Use it.** `c` creates a VM, `enter` opens its console, `s` starts or stops,
   `l` follows the log, `x` deletes, `h` shows another host, `?` lists every key.
   From a terminal, `nixarchy-vm` does the same for disposable VMs. Never run
   `nixarchy-apply` or delete a VM unless the owner asked for it.

## Layout

| Path | Owns |
| --- | --- |
| `Model.js` | All logic: parsing CLI, systemd and apps.nix output, rows, validation, the snippet grammar, the agent prompt and reply, presets, and every command's argv. Pure `.pragma library` with no QML, tested under Node. |
| `schema.json` | The JSON Schema handed to the agent. One copy, read at runtime and by the tests. |
| `qmldir` | Declares `MicrovmState` a singleton, so the bar and the menu share one instance. |
| `MicrovmState.qml` | Data, polling, the upstream verdict, the operation lock, the stream log, the agent call, and every `Process`. |
| `RemoteHost.qml` | One visit to another host over ssh: the login, its polls, its rows, at most one change at a time, its close. `MicrovmState` makes one per pick. |
| `MicrovmView.qml` | Interaction: modes (list / form / review / log / hosts), cursor, filter, confirmations, keys. Shared by both surfaces. |
| `VmList.qml`, `CreateForm.qml`, `LogView.qml`, `ShortcutSheet.qml`, `StepBar.qml` | Drawing pieces used by the view. |
| `Panel.qml` | The bar widget host: glyph, `KeyboardPanel` popup, and IPC target `nixarchy.microvm.bar`. |
| `Menu.qml` | The menu host (manifest kind `menu`). A full-screen, undimmed layer that only catches a click outside the card; the card is sized and placed from the focused screen (`Model.menuGeometry`). |
| `manifest.json` | Plugin id `nixarchy.microvm`, kinds `menu` + `bar-widget`, settings schema. No `keepLoaded`: the view loads on first open. |
| `flake.nix` | The package (an explicit `files` list, copied as real files) and `checks.<system>.default`. |
| `share/omarchy-menu.jsonc` | The Omarchy menu row users paste in. |
| `tests/` | Node tests for `Model.js` (`tests/run.js`). |
| `docs/` | The user guide and the GitHub Pages site. `docs/upstream.md` tracks the upstream requirements and #843. |
| `intent/`, `spec/`, `plan/` | Design artifacts for each task. See Workflow. |

## Commands

```bash
node tests/run.js                              # Model tests
nix flake check                                # everything flake.nix enforces; each block names itself
nix flake check --all-systems --no-build       # aarch64 evaluates
nix build                                      # the plugin folder, exactly as nixarchy links it
omarchy plugin validate "$(readlink -f result)"
```

To see the repo the way `omarchy plugin add` would, validate a fresh clone rather than
the working tree. The `result` link that `nix build` leaves behind is a symlink, so
validating `.` fails once you have built:

```bash
d=$(mktemp -d) && git clone -q . "$d/p" && rm -rf "$d/p/.git" && omarchy plugin validate "$d/p"
```

## Verifying live (on a nixarchy desktop)

1. **Install a copy with the shell stopped** (a symlinked checkout does not
   reload on `rescanPlugins`). Changing a plugin folder, or saving
   `shell.json`, while the shell runs makes it reload live, and that reload
   blanks the bar (nixarchy#847). Stop, swap, start:
   ```bash
   while quickshell kill -p "$OMARCHY_PATH/shell" --any-display >/dev/null 2>&1; do :; done
   rm -rf ~/.config/omarchy/plugins/nixarchy.microvm
   cp -rL result ~/.config/omarchy/plugins/nixarchy.microvm
   chmod -R u+w ~/.config/omarchy/plugins/nixarchy.microvm
   omarchy-restart-shell    # nothing left to kill, so it only starts the shell
   ```
   The first time, run `omarchy plugin enable nixarchy.microvm` before
   `omarchy-restart-shell`: it writes `shell.json`. Putting the owner's
   plugin back (the Home Manager link) goes in the same order.
2. **Wait for the shell** until `omarchy-shell shell ping` answers.
3. **Check the log and the bar.** Get the instance from `qs list --all`, then
   run `qs log -i <instance>`. The bar is healthy when
   `qs log -i <instance> | grep -c pluginBarApiFor` is 0 and
   `qs ipc -p "$OMARCHY_PATH/shell" show | grep -cx 'target omarchy.bar'`
   is 1. A blank bar (only a chevron) means restart the shell before anything
   else: the ai-mirror control dialog is drawn in the bar, so every control
   request lapses unseen while it is blank.
4. **Open each surface:**
   - the menu: `omarchy-shell shell toggle nixarchy.microvm '{}'`, or
     `'{"create":true}'` to open straight into the form;
   - the popup: `omarchy shell nixarchy.microvm.bar open`.
5. **Confirm what is up** with `hyprctl layers -j`. The menu's namespace is
   `nixarchy-microvm-menu` (full-screen, but drawn only where the card is).
6. **Test VMs:** disposable ones named `t1`, `t2` and so on, removed with
   `nixarchy vm rm` when done. A permanent test machine is one `p1` line in
   `apps.nix`, removed with `nixarchy-opt-remove
   programs.nixarchy.services.microvm.machines.p1`. Never run `nixarchy-apply` as
   part of a test unless the owner asked for a rebuild.

## Retaking the captures

Real captures only, taken in a throwaway sandbox desktop, never on somebody's
own. Only the plugin, `demo-*` VMs and the invented hosts `workshop` and `attic`
may be seen. No login, key or token goes into the sandbox, so AI assist has no
picture.

1. **Create the sandbox.** Check that no VM named `shots` exists, then:
   ```bash
   nixarchy-vm create shots --template nixarchy-desktop
   nixarchy-vm run --detach --no-ssh-agent --no-gpg-agent shots
   share=~/.local/state/nixarchy/microvm/shots/share   # /mnt/host inside
   nix build && cp -rL result "$share/plugin" && chmod -R u+w "$share/plugin"
   cp docs/capture-stage.sh "$share/"
   ```
2. **Optional, saves a long download.** The sandbox sees this host's store but
   not its records. Build the demo templates here, at the revision that
   `nixarchy-vm` names, and hand the records over. Keep the `-o` links until you
   are done: a store cleanup would take the running demo VMs with it.
   ```bash
   flake=$(grep -o 'github:olafkfreund/nixarchy/[0-9a-f]\{40\}' "$(readlink -f "$(command -v nixarchy-vm)")" | head -n 1)
   for t in shell python node; do nix build -o "demo-$t" "$flake#microvm-$t"; done
   nix-store --dump-db $(nix-store -qR demo-shell demo-python demo-node \
     $(nix flake archive --json "$flake" | grep -o '/nix/store/[^"]*')) > "$share/db.dump"
   ```
3. **Stage it.** In `nixarchy-vm console shots`, run
   `bash /mnt/host/capture-stage.sh` and wait for `staged`. The script says what
   it leaves running.
4. **Drive it, inside the sandbox.** Export `XDG_RUNTIME_DIR`,
   `HYPRLAND_INSTANCE_SIGNATURE` and `WAYLAND_DISPLAY` first.
   - Open a surface as in "Verifying live", step 4. Send keys with `wtype`, and
     only while `hyprctl layers -j` shows `nixarchy-microvm-menu` or
     `omarchy-keyboard-panel`.
   - Park the pointer with
     `hyprctl dispatch 'hl.dsp.cursor.move({ x = 1279, y = 700 })'`, or a hover
     tooltip stays in the shot.
   - Stills: `grim /mnt/host/NAME.png`, cropped to the card afterwards.
   - Recordings: `wf-recorder -c libx264 -r 20`, built on the host and run from
     its store path. `wl-screenrec` needs graphics hardware the sandbox lacks.
   - It is slow: a VM inside it takes about two minutes to boot, a list on
     `workshop` about six seconds. Wait for each step, and cut the waiting.
   - The permanent VM is written to the sandbox's own `apps.nix`. Never apply it.
5. **Encode** WebM (VP9, `-crf 34`) and MP4 (H.264, `-crf 24`). Look at every
   still, and at a frame sheet of every video (`ffmpeg -vf fps=1,scale=…,tile=…`),
   before committing. `docs/img/` must stay under 8 MB, and CI enforces it: it
   ships inside every `omarchy plugin add` clone.
6. **Remove** the sandbox: `nixarchy-vm stop shots`, then `nixarchy-vm rm shots`.

## Rules

Each rule records a real failure or a hard constraint. A rule carrying
`(checked: <name>)` is enforced by the `# check: <name>` block of that name in
`flake.nix`, which is the source of truth for what `nix flake check` does; the
`docs-sync` check fails if the two lists ever disagree. `(by hand)` means what
it says.

The checks with no rule of their own here: `(checked: tests)` runs
`tests/selftest.js` and `tests/run.js`; `(checked: manifest)`,
`(checked: entry-points)` and `(checked: schema)` assert the manifest loads,
its entry points exist, and `schema.json` is strict with no `$schema` key;
`(checked: binds)` keeps the default chord verbatim in `microvm-binds.lua`;
`(checked: img-budget)` holds `docs/img` under 8 MB; and `(checked: docs-sync)`
is the check that keeps this paragraph honest.


- **No symlinks anywhere in the repository.** *(checked: symlinks)* `omarchy plugin add` clones this repo
  *as* the plugin folder, and `omarchy-plugin-validate` refuses any symlink inside
  it. That is why `CLAUDE.md` imports `AGENTS.md` instead of linking to it.
- **A surface derives its card from the screen and its body from the height its
  host gave it.** *(by hand)* No render transform: text is laid out at the size it
  is drawn. `Style.space()` is a rem unit and tracks the desktop text size only,
  so a fixed `Style.space()` dimension is the same physical size on every monitor.
- **No hardcoded colours.** *(checked: colours)* Use `Color.*`, `Style.*` and
  `Border.*` tokens, so themes switch cleanly. Hex in either quote style, a CSS
  colour function in a string, a bare colour name and an all-literal `Qt.rgba`
  all fail, in `*.qml` and `Model.js`. `"transparent"` and a `Qt.rgba` derived
  from a token are allowed.
- **No `pacman` or `yay`**, not even in comments. *(checked: pacman)* nixarchy
  fails the rebuild on them. The whole clone is scanned except `intent/`,
  `spec/`, `plan/`, `flake.nix` and the allow-list itself; every other
  legitimate occurrence is one reviewable line in `tests/pacman-allowed.txt`.
- **A new runtime file goes in the `files` list in `flake.nix`**, or it is not in
  the package. *(checked: files-list)* The repository root minus a deny-list must
  equal the package, both ways, so an unrecognised new root file fails until
  someone classifies it.
- **Run external commands by name from `PATH`.** The one exception is
  nixarchy.pkg's adapter, which is not on `PATH` and is resolved at
  `$XDG_CONFIG_HOME/omarchy/plugins/nixarchy.pkg/bin/nixarchy-pkg`, and every
  feature that needs it is hidden when it is missing. A missing command fails
  silently inside a QML `Process`, so document it as a requirement.
- **Argv arrays only, never `sh -c`.** Every command is built in `Model.js` as an
  array and returns `null` on invalid input. The one exception is
  `Model.remoteArgv`: ssh hands a single string to a shell on the far side, so
  every argument is single-quoted, and one holding a quote, a backslash, a
  control or a non-ASCII character is refused, never repaired. No other function
  builds an ssh command to a host.
- **A remote host is contacted only when picked, and changed only by four fixed
  steps.** *(by hand)* It must be on in `~/.config/nixarchy/microvm/hosts`,
  picked, and a surface open. The reads are the fixed table `REMOTE_READS`; the
  changes are `create`, `run`, `stop` and `rm` of one disposable VM, built only by
  `Model.remoteStepArgv` and sent only by `MicrovmState.changeRemote`. Everything
  else that changes something calls `MicrovmState.localOnly()` first. The user's
  ssh configuration is read as text (`Model.parseSshConfig`), never with `ssh -G`,
  which can run its `Match exec` commands. A failed login is not retried without a
  key press.
- **A remote change belongs to the host it was asked for.** *(by hand)* A question
  and the form keep a target (`MicrovmState.target`: host and number of the pick) and
  the VM as it was; if either differs at the answer, nothing is sent, here or there.
  All commands of a change are built before the first runs, and it is never
  repeated. It counts in the shared lock (`opRemote`), and `RemoteHost.leave()` waits
  for its end: the one case where a connection outlives the surfaces.
- **Nothing is started on a remote host without a sure "yes" on lingering, or when
  an agent lane there cannot be turned off** (`Model.startBlocked`,
  `Model.laneFlags`).
- **The hosts file is rewritten only when it was read whole.** *(by hand)* A line
  that is not a host name, or a read error other than "not there", blocks
  writing, and a change counts only once it is saved.
- **The agent's reply is data for the form and nothing else.** `schema.json`
  goes *out* with the call, as `--json-schema`, to shape the model's answer; it
  is not a gate on the way back. The gate is the per-field conversion in
  `Model.applyAgentReply`, which is stricter than the schema: a value of the
  wrong type is dropped rather than coerced, a key absent from `AGENT_FIELDS`
  is dropped — so `sshKey`, `describe` and `editing` are not agent-settable at
  all — `kind` must be in `KINDS`, and strings pass `sanitize` at the field's
  own length. Every value that survives goes through `validateForm` as if the
  user had typed it, is shown, and is confirmed by them; `machineSnippet`
  refuses the line outright if `nixSafe` ever fails on it. The schema and
  `AGENT_FIELDS` may not name different fields *(checked: schema-fields)*.
  Nothing in a reply is executed, and the call itself runs `claude` with
  `--restricted --strict-mcp-config --tools ""`.
- **A secret value never enters the plugin.** *(by hand)* `t` passes a pointer to
  `nixarchy-vm secret import` (or opens a terminal for a typed value); the plugin handles names only,
  and no value reaches an argv, a log, an error or a record. Never read a
  decrypted secret while testing.
- **`REFUSED_SHARES` is pinned to `tests/fixtures/microvm-refused-shares.nix`.**
  *(by hand)* `tests/model/shares.test.js` compares the two, so a change to
  upstream's list is a fixture change plus a `Model.js` change in one commit.
- **Presets are data for `applyAgentReply` and nothing else.** *(by hand)* The
  folder is read only by `Model.presetNamesArgv` and then `Model.presetsArgv`,
  bounded (`timeout 2` each, 16 KiB a file, 32 examined, 9 kept), on the first open and on `u`, never on a timer.
  A preset is parsed by `Model.parsePreset` and filled through
  `applyAgentReply`; it cannot set `startNow`, `sshKey`, `describe` or
  `editing`, and nothing in it is executed.
- **Every permanent-VM write goes through nixarchy.pkg's writers.** `opt set`,
  `opt replace`, `nixarchy-opt-remove` and `nixarchy-service-enable`, never a file
  write, never `/var/lib/microvms`, never a unit file, never the flake. Applying is
  `nixarchy-apply` in a terminal the user watches.
- **The snippet grammar is the only Nix this repository emits**, and
  `Model.parseMachineSnippet` must keep reading everything `Model.machineSnippet`
  writes (`parse(emit(f)) == f` is a test). A line a user changed by hand outside the
  grammar is shown read-only, never rewritten.
- **One supported upstream, one verdict.** `nixarchy vm` must have `list --json`,
  `templates --json`, `run --detach`, `console` and `set-template` (nixarchy#762),
  and nixarchy.pkg, when installed, must have `opt replace` (nixarchy-pkg#19).
  Every action is absent until the probes finish (`"checking nixarchy…"`), and on an
  older host `Model.upstreamVerdict` returns one message naming what to update.
  `nixarchy-service-enable --help` (nixarchy#843) is still detected at runtime.
- **Disposable state is never touched except through `nixarchy-vm`.** No file
  under the state directory is written by this plugin.
- **One mutation at a time, via the singleton.** Start, stop, restart, create, edit
  and delete are refused while another mutation runs, from either surface, and
  multi-step actions (create-and-start, stop-and-delete) hold the lock throughout.
  Listing, console, logs, copy, apply and the agent call never lock.
- **One `singleton MicrovmState` line in `qmldir`.** *(checked: singleton)*
  Without it the bar and the menu each get their own state, and "one mutation at
  a time" silently stops holding.
- **Lists read through a QObject `var` property are Qt sequence wrappers, not JS
  arrays.** Check `length`, not `Array.isArray` (see `Model.settingsFor`).
- **The surfaces are keep-loaded.** `open()` resets the view and then focuses
  whatever belongs to the *final* mode, via `Qt.callLater`. It never touches the
  stream or the log.
- **Nothing polls while every surface is closed.** The bar's slow poll for the
  glyph and a stop-and-delete in progress (at most 90 s) are the only exceptions.
  Notifications ride those existing reads and the exit of an operation already
  running; they add no timer and no poll.
- **Notification text is a VM name and a fixed phrase.** *(by hand)* Never
  command output, stderr or a log line (`Model.notifyArgv`).
- **Logic goes in `Model.js`, with a Node test.** Keep QML to drawing and wiring.
- **A user-visible change updates `docs/usage.md` and the README in the same PR.**
  *(by hand)* The README holds the key tables; `docs/usage.md` points at them
  (`docs/usage.md:11`) rather than repeating them, so a key change is a README
  change plus whatever prose in `docs/usage.md` describes the behaviour.

## Workflow

Any task that is tracked as an issue, or that touches more than one file, goes
through three artifacts named with the slug `YYYY-MM-DD-<issue>-<slug>`. Typos,
lock bumps and one-line config changes are exempt.

1. `intent/<slug>.md` (why), committed as `status: draft`. Stop for the owner's
   review.
2. After approval, `spec/<slug>.md` (what). Stop.
3. After approval, `plan/<slug>.md` (how, self-contained). Stop.
4. Implement only once the plan is `status: approved`.

- Never approve an artifact yourself.
- Record each approval as its own commit, for example
  `docs(plan): approve <slug> (#N)`.
- Make one commit per plan step, and cite the step.
- If the work deviates from the plan, update `plan/` in the same commit as the
  code.
- The PR links all three artifacts and closes the issue. Review compares the diff
  to `plan/`.

Branches are named `feat|fix|docs/<issue>-<slug>`. Commit subjects use Conventional
Commits (`feat:`, `fix:`, `docs:`, `build:`, `ci:`, `refactor:`), each with the
issue number.

## Known follow-ups

- codex as an assist agent, once a no-tools mode is verified by behaviour.
- Disposable rename, and per-VM memory and cores.
- nixarchy#843 in `docs/upstream.md`: detected at runtime until it ships.
