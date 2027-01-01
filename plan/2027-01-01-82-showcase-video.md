---
status: approved
issue: 82
tiers:
  1: "light — media files swapped, docs/img budget is a check"
  2: "light — documentation text in two files"
  3: "light — one line in the staging script and the version"
reviewers:
  - codex (diff)
files:
  - plan/2027-01-01-82-showcase-video.md
  - docs/img/
  - docs/index.md
  - README.md
  - docs/capture-stage.sh
  - manifest.json
dependencies: []
---

# Plan: the showcase video, and a page that knows remote changes

## Why

Release 4 (#80) lets the panel create, start, stop, restart and delete
disposable VMs on another host. The showcase page and one README item still say
the opposite, and two pictures and one recording show a list without those
buttons. There was also no video of the whole plugin.

## Proposed outcome

- **O1.** The page opens with a one-minute video, and the README links to it.
- **O2.** No user-facing text or picture says another host can only be looked at,
  except for permanent VMs, where it is true.
- **O3.** The staging script leaves `workshop` in a state where VMs can be started.
- **O4.** The manifest says 1.2.0.

## Design

- `docs/img/showcase.mp4`: 1920x1080 H.264, 1.7 MB, silent. Real screenshots from
  a throwaway sandbox, mostly one per key press, waiting cut. H.264 alone: every browser
  plays it, and a WebM copy would only add weight to each clone.
- The recording of a start from the bar moves down to the paragraph on the bar.
- `rec-remote.*` is removed: it shows release 3, and the video shows the same and more.
- `hosts.png` and `remote.png` are cropped from the same session as the video.
- Rejected: GitHub's own player in the README. It needs an upload by hand in the
  web editor; a link to the page does the job.
- Risk: the page is published on every push to `main`, so this merges after #81.

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 The page opens with the video, and the README links to it | the page built and looked at | pre-merge |
| O2 Nothing says another host can only be looked at, permanent VMs excepted | a search of the texts, the pictures looked at | pre-merge |
| O3 The staging script turns lingering on for its own user | shellcheck; done by hand in the sandbox for the video | pre-merge |
| O4 The manifest says 1.2.0 | `nix flake check` | pre-merge |

## Steps

1. `docs/img/`: add `showcase.mp4`, replace `hosts.png` and `remote.png`, remove `rec-remote.*` → verify by the `img-budget` check and by looking at each
   Deps: none
2. `docs/index.md`, `README.md`: the video, its link, and the texts about other machines → verify by building the page and searching for the old wording
   Deps: 1
3. `docs/capture-stage.sh`: lingering for `dev`; `manifest.json`: 1.2.0 → verify by shellcheck and `nix flake check`
   Deps: none

## Tests

`node tests/run.js`, `nix flake check`.

## Rollback

Revert the merge.

## Deviations

- Step 1: `rec-remote.mp4` stays, because the 1.1.0 release notes link to it on the
  published site. The page no longer uses it; only the WebM copy is removed.

## Evidence

- 1: c4342e0
- 2: 683c4c2
- 3: 6bfa55c
- O1: `jekyll build` and a headless browser → the video is the first figure, its first frame shown
- O2: a search for the old wording in `docs/` and `README.md` → no match; both stills looked at
- O3: `shellcheck docs/capture-stage.sh` → clean; the script itself was not run again
- O4: `nix flake check` → pass; `node tests/run.js` → 295 passed, 0 failed

## Review triage

- codex-diff r1: 2 findings
- codex-diff r1 F1 README and page do not say that a confirmed change outlives the panel => fixed (README.md, docs/index.md)
- codex-diff r1 F2 caption promises the same buttons as for local VMs => fixed (docs/index.md)
