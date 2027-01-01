---
status: approved
issue: 66
intent: intent/2026-12-04-66-start-timing.md
---

# Spec: show the last start's timing on the VM card

## Design

### Parsing (`Model.js`, `parseVmList`)

Add `timing: parseTiming(item.timing)` to each parsed VM. `parseTiming`
returns `{buildMs, startMs, source}`, or `null` unless all of these hold:

- `build_ms` is a finite number, `0 <= n < 1e7`;
- `start_ms` is `null`, or a number in the same range;
- `source` is `"prebuilt"` or `"flake"`.

Anything else, including an older host with no key, gives `null`. `at` is not
used. The upstream verdict is unchanged, because `timing` is optional.

### Text (`Model.js`)

- `timingText(t)` returns `last start <s> · <source>`, or `""` for `null`.
  `<s>` is `(buildMs + (startMs || 0)) / 1000`, shown with one decimal below
  100 s and as a whole number above, with the unit `s`. Examples:
  `last start 0.3 s · prebuilt` and `last start 7.4 s · flake`.
- `slowStartText(t)` returns `timingText(t)` only when `source` is `"flake"`,
  and `""` otherwise.
- `disposableRows` copies `vms[i].timing` onto the row. `rowsFor` derives
  `timingText` and `slowStartText`.
- Both names join `ROW_FIELDS`, as strings, so the `ListModel` keeps them.
- Permanent rows have no timing, so both stay `""`.

### Drawing (`VmList.qml`)

- **The overview card's last line**, `card.info.configText`
  (`VmList.qml:321`), becomes
  `Model.join([card.info.configText, card.row.timingText], " · ")`.
  - For a disposable VM, `configText` is always empty: `overviewCard` builds
    it only from `row.memory`, which only permanent rows have. So the timing
    fills an existing, empty line.
  - The card keeps its five lines. `cardHeight` and
    `Model.cardsNaturalHeight` are unchanged.
- **The list row's second detail line** (`VmList.qml:504`) appends
  `rowSurface.row.slowStartText`, so only a start that came from the flake
  shows up there.
  - The line already uses `root.dim` and `visible: text !== ""`, so no colour
    or layout changes.
- No new `Process`, poll or timer. The values ride the `list --json` read
  `MicrovmState` already makes.

### Docs

- `docs/usage.md`: one sentence in the overview description saying what the
  line means: prebuilt against flake, and the `programs.nixarchy.vm.prebuild`
  option.
- `README.md`: the keys do not change, so it is touched only if it describes
  the card's lines. It is checked during step 3.

## Alternatives rejected

- **A sixth card line.** It would change `cardHeight` and
  `cardsNaturalHeight` for every card, and the empty `configText` line already
  exists for disposable VMs.
- **Showing `build_ms` and `start_ms` separately.** That is more than a user
  acts on. The sum, plus the source, answers "was it fast, and why".
- **Showing raw `source` text from the CLI.** It is limited to the two known
  values. Anything else is `null`, so CLI text never reaches the screen.

## Risks

- **A future nixarchy that adds a third `source`** shows nothing until the
  plugin learns it. That fails safe.
- **Width:** the card line elides as all lines do (`elide: Text.ElideRight`).
  The text is at most about 26 characters.
- No host risk: this is the plugin only. It deploys through the
  `nixarchy-microvm` pin bump in nixos_config, as #59 and #61 did.

## Verification

- `node tests/run.js` with a new `tests/model/timing.test.js`:
  - `parseTiming`: a valid object, `start_ms: null`, a missing key, a wrong
    type, a negative or huge number, and an unknown `source`;
  - `timingText` and `slowStartText`: rounding at 0.3 s, 7.4 s and 120 s,
    and `null` giving `""`;
  - `parseVmList` with and without `timing`, and `rowsFor` carrying both
    fields.
- `nix flake check` (all blocks), then `nix build` and
  `omarchy plugin validate "$(readlink -f result)"`.
- **Live** (AGENTS.md "Verifying live"), with a throwaway `t1` on the desktop,
  where prebuild is on for `agent-claude`:
  - run it, open the overview, and see `last start 0.x s · prebuilt`;
  - a `shell` VM, which is not prebuilt, shows the flake suffix on its row;
  - remove `t1` afterwards.
