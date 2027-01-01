---
status: approved
issue: 66
author: olafkfreund
---

# Intent: show the last start's timing on the VM card

## Problem

nixarchy#2088 added `timing` to `nixarchy vm list --json` for disposable VMs:
`{build_ms, start_ms, source, at}` for the last run. `source` is `prebuilt`
or `flake`. It is now live on the desktop and the laptop, with
`programs.nixarchy.vm.prebuild` set.

The plugin drops it. `Model.js` parses `name`, `template`, `running`, `dir`,
`shares`, `secrets` and `forwarding`, and nothing else. So a user cannot see
from the UI:

- whether a VM started from a prebuilt runner (about 45 ms) or from a flake
  evaluation (about 7 s);
- that a template they use often is missing from `prebuild`.

## Proposed outcome

- The selected disposable VM's card (overview) and its list row detail show
  the last start, for example `last start 0.3 s · prebuilt`, or
  `last start 7.4 s · flake`.
- The figure is `build_ms + start_ms`. An attached run has `start_ms`
  `null`, so it shows the build time only.
- Nothing is shown when `timing` is `null`, for a VM never run, or absent,
  on an older nixarchy. The upstream verdict does not change: `timing` is
  optional.

## Affected users and systems

- `Model.js`: parsing `timing`, and a pure formatter with Node tests.
- `VmList.qml` (the card and row text) and possibly `MicrovmState.qml`. No
  new process and no new poll: it rides the existing `list --json` read.
- `README.md` and `docs/usage.md`, if the card's description changes.
- Permanent VMs: no `timing` upstream, so nothing changes for them.

## Constraints

- AGENTS.md rules: logic in `Model.js` with a test, no hardcoded colours, and
  the card height derived as today. If a line is added, update
  `Model.cardsNaturalHeight` and `cardHeight` together.
- A field from the CLI is data. It is formatted as a number and an enum,
  never shown as raw text.
- No new polling (the rule "Nothing polls while every surface is closed").

## Open questions

1. **Where to show it.** I suggest the overview card, as one more short line,
   and a dim suffix on the list row only when `source` is `flake`, so slow
   starts stand out. Alternatively, card only.
2. **Whether to also hint `prebuild`** when a VM keeps starting from
   `flake`: "add it to vm.prebuild". I suggest no: one fixed phrase at most,
   and it can come later.

## Decisions (owner, on approval)

The open questions were settled as suggested: one line on the overview card,
and a dim suffix on the list row only when the last start came from `flake`.
There is no `prebuild` hint for now.
