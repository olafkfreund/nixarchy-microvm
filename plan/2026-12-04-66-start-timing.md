---
status: approved
issue: 66
spec: spec/2026-12-04-66-start-timing.md
tiers:
  1: standard   # new parser and formatter in Model.js; Node tests
  2: light      # two QML bindings, under 10 lines; flake check + live look
  3: light      # docs sentence; docs-sync / tests in nix flake check
coders: {}      # three short sequential steps: the manager does them
reviewers:
  - codex       # plan review (agent-team default; step 1 is standard)
  - agy         # diff review: a provider other than the implementer (Claude)
---

# Plan: show the last start's timing on the VM card

Approved decisions, carried over from the intent and spec:

- **Parsing.** `parseVmList` adds `timing: parseTiming(item.timing)`.
  `parseTiming` returns `{buildMs, startMs, source}` only when all hold:
  - `build_ms` is a finite number in `[0, 1e7)`;
  - `start_ms` is `null`, or a number in the same range;
  - `source` is `prebuilt` or `flake`.

  Anything else gives `null`. `at` is ignored. The upstream verdict is
  unchanged.
- **Text.**
  - `timingText(t)` gives `last start <s> · <source>`, or `""` for `null`.
    The seconds are `(buildMs + (startMs || 0)) / 1000`, with one decimal
    below 100 and whole above, followed by ` s`.
  - `slowStartText(t)` gives the same text only for `flake`.
- **Drawing.**
  - The overview card's last line (`card.info.configText`,
    `VmList.qml:321`) becomes
    `Model.join([card.info.configText, card.row.timingText], " · ")`. It is
    empty today for disposable VMs, so the card keeps five lines and its
    height.
  - The list row's second detail line (`VmList.qml:504`) appends
    `slowStartText`.
- **No new process, poll or timer.**

## Revisions after Codex's plan review

These override the step text below where they differ.

1. **Step 1 also updates `tests/model/parsing.test.js:39`.** That
   exact-shape record gains `timing: null`. `tests/run.js` finds the new
   file by itself.
2. **Step 1 asserts through `rowRecord`.** Both strings must survive it
   exactly, and a permanent row must have both as `""`. The QML views
   receive `rowRecord` output and update only `ROW_FIELDS`
   (`VmList.qml:65-75`); `tests/model/forwarding.test.js:60` uses the same
   path.
3. **Non-finite values.** `JSON.parse("1e400")` is `Infinity`, so the
   earlier claim was wrong.
   - Test `parseTiming` directly with `Infinity` and `NaN`, and feed
     `parseVmList` a raw `"build_ms":1e400`.
   - An object with `start_ms` missing (not `null`) is invalid, which keeps
     it apart from an attached run's `null`.
4. **Step 3 updates `README.md:282`**, which describes what the overview
   cards show, as well as `docs/usage.md`. Both passages are read back,
   since `nix flake check` does not check their content.
5. **Live test.**
   - Before anything, check that neither `t1` nor `t2` exists. Stop on a
     collision, and remove only VMs this run created.
   - Commands:

     ```bash
     nixarchy vm create t1 --template agent-claude && nixarchy vm run --detach t1
     nixarchy vm create t2 --template shell && nixarchy vm run --detach t2
     ```

   - Confirm both sources with `list --json`: t1 is `prebuilt` and t2 is
     `flake`.
   - The row: t2 shows the suffix and t1 shows none.
   - The card: the text matches the measured sum of `build_ms` and
     `start_ms`, not an assumed figure.

## Steps

1. **Model.** `Model.js` and a new test file `tests/model/timing.test.js`.
   - `parseVmList` (about line 282): add the `timing` field. Write
     `parseTiming` beside the other `parse*` helpers.
   - Write `timingText` and `slowStartText` near `forwardingText` (around
     line 591).
   - `disposableRows` (about line 433): `row.timing = vms[i].timing || null`.
     `baseRow` gets `timing: null`.
   - `rowsFor` (about line 620): set `full.timingText` and
     `full.slowStartText`.
   - `ROW_FIELDS` (line 597): append `"timingText", "slowStartText"`, both
     strings.
   - Tests, using the harness style of `tests/model/rows.test.js`:
     - `parseTiming`:
       - valid;
       - `start_ms: null`;
       - missing;
       - a string `build_ms`;
       - a negative value;
       - `1e9`;
       - `source: "cache"`;
       - `NaN` and `Infinity` (through `JSON.parse`, they arrive as `null`
         or strings, so cover what JSON can carry).
     - Text: 300 ms with `prebuilt` gives `last start 0.3 s · prebuilt`;
       7051 + 230 with `flake` gives `last start 7.3 s · flake`; 120000 gives
       `120 s`; `null` gives `""`. `slowStartText` is `""` for `prebuilt`.
     - `parseVmList` with and without `timing`, then `rowsFor` carrying both
       fields. A permanent row has both fields `""`.
   - Verify: `node tests/run.js` passes. Show red: make `parseTiming` accept
     any `source`, and the unknown-source test fails. Restore it.
   - Traps:
     - `.pragma library` means no QML in `Model.js`;
     - `ListModel` drops untyped fields, hence `ROW_FIELDS`;
     - `sanitize` is not needed, because nothing raw is shown.

2. **QML.** `VmList.qml`.
   - Line 321: `text: Model.join([card.info.configText, card.row.timingText], " · ")`.
   - Line 504: add `rowSurface.row.slowStartText` to that line's `join`
     list.
   - Verify:

     ```bash
     nix flake check
     nix build
     omarchy plugin validate "$(readlink -f result)"
     ```

   - Traps:
     - no hardcoded colours (`checked: colours`);
     - no new root file (`files-list`);
     - card height constants untouched.

3. **Docs.** `docs/usage.md`, "The overview" → "Each card shows" (about
   line 182).
   - Add the last-start line: prebuilt against flake, pointing to
     `programs.nixarchy.vm.prebuild`. The README describes keys, not card
     lines; check it and leave it unless it lists card lines.
   - Verify: `nix flake check`.

## Tests

```bash
node tests/run.js
nix flake check
nix build && omarchy plugin validate "$(readlink -f result)"
```

Live, per AGENTS.md "Verifying live": a copy installed with the shell stopped.

1. On the desktop, `nixarchy vm create t1 --template agent-claude` (prebuilt), then
   `run --detach t1`.
2. Open the overview. The card reads `last start 0.x s · prebuilt`.
3. `t2 --template shell` (not prebuilt): its list row shows the flake
   suffix.
4. Remove `t1` and `t2`, and put the owner's plugin back.

## Rollback

Revert the merge. The plugin ignores `timing` again. No state, no settings.
