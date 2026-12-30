---
status: approved
issue: 78
tiers:
  1: "standard — one message in Model.js with a Node test, and its row in the guide"
  2: "standard — captures inside a sandbox desktop; checked by looking at every picture"
  3: "light — documentation, checked by nix flake check and a local read of the page"
  4: "light — a version number in manifest.json, checked by the manifest check"
reviewers:
  - codex          # plan review (agent-team)
  - codex (diff)   # diff review after step 4: Claude implements
files:
  - Model.js
  - tests/model/remote.test.js
  - docs/capture.sh        # removed
  - docs/capture-stage.sh
  - docs/img/*
  - docs/index.md
  - docs/usage.md
  - README.md
  - AGENTS.md
  - manifest.json
  - plan/2026-12-30-78-december-showcase.md
dependencies: []
---

# Plan: showcase, pictures and news for the December releases

All steps stay with the manager: each needs the one before it.

## Why

The plugin gained buttons, duplicating, a key footer and other hosts, but the
showcase and its pictures still show 1.0.0, and nobody has been told.

Trying it on two real hosts worked: list, console, log, one login a visit. It
also showed that the advice for an unknown host key is wrong for some people.
With `UserKnownHostsFile /dev/null` in the SSH configuration, ssh saves no
key, so every host is refused and `ssh HOST` in a terminal changes nothing.

## Proposed outcome

- **O1.** The message and the guide for an unknown host key lead to a host that
  works, also when the SSH configuration saves no keys.
- **O2.** Every picture and recording in `docs/img` is new, taken in the
  sandbox, and shows no real host name, file or window of the owner's.
- **O3.** The showcase, README and guide describe what the three releases added.
- **O4.** The plugin is released as 1.1.0, from the merge commit.
- **O5.** A news post with pictures is on nixarchy's discussions page.

## Design

**Host keys.** The plugin keeps insisting on a known key. The message becomes
"Its host key is not saved on this machine; see Host keys in the guide". A
*changed* key keeps its own warning. The guide gets a "Host keys" part:

- Normally: `ssh HOST` once, compare the fingerprint with one read on the
  machine itself (`ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`), accept.
- When the configuration has `UserKnownHostsFile /dev/null`, that saves
  nothing. One remedy on NixOS is `programs.ssh.knownHosts.<name>` with
  `hostNames` (the name after `HostName`, or `[host]:port` for another port) and
  the public key read on the machine itself, then a rebuild. ssh reads that
  system-wide file whatever the user's line says. The other is to give that
  host a real `UserKnownHostsFile` again.

Rejected: accepting a new key by itself (a stranger's machine would be trusted
unseen); a key file of the plugin's own (a second list to keep right).

**Pictures.** Taken in a `nixarchy-desktop` sandbox VM, not on the owner's
desktop: a stock desktop with nothing private in it, which an agent may drive
without a dialog. Tried on 30 December with nixarchy
(`9063c609`), all of it working:

- this branch's build in both the menu and the bar popup;
- a VM running inside the sandbox;
- an invented second host, `workshop`: a second sshd in the same guest, another
  user, its own `demo-build` (running) and `demo-web`. `h`, `space`, `enter`
  shows its list;
- stills with `grim`, and a 20 fps H.264 recording with `wf-recorder` and
  `libx264` (`wl-screenrec` needs graphics hardware the sandbox lacks).

It is slow under load: a list on `workshop` took about 6 s, so a recording waits
for each step, and the waiting is cut to a length the caption does not deny.

**AI assist.** It needs a signed-in agent, and no login goes into the sandbox.
Its two old pictures and its recording leave the page and the repository; the
text stays. Rejected: keeping media of the old look.

**Version.** 1.1.0: new features, nothing removed.

**Risks.** The sandbox renders in software, so recordings may be less smooth.
`docs/img` must stay under 8 MB (4.9 MB now).

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 the host key advice works | Node test; one throwaway sshd, `UserKnownHostsFile /dev/null`: refused before, connected after its key is in the system-wide file, refused with the other warning after its key changes | pre-merge |
| O2 only new pictures, nothing private | table of every file in `docs/img` with its take in Evidence; every still and a frame sheet of every recording looked at | pre-merge |
| O3 the three releases are described | table in Evidence: each feature of #73, #75 and #77 and its line in the showcase, README and guide; the pages built with Jekyll and read | pre-merge |
| O4 released as 1.1.0 | `gh release view v1.1.0` is no draft, the tag is the merge commit, the built package's manifest says 1.1.0 | post-merge |
| O5 the news post is up with working pictures | the discussion opened in a browser, every picture and link followed | post-merge |

## Steps

1. `Model.js` `remoteProblem`: the new message. `docs/usage.md`: "Host keys"
   under "VMs on another host", and the row in the troubleshooting table;
   `README.md` "Remote hosts" (its plain "run `ssh HOST`") points there.
   → verify by `node tests/run.js` (test first, red) and the O1 run
   Deps: none
   Traps: no real host name anywhere.
2. Pictures, in a sandbox VM `shots` that I create and remove.
   - Stills: `popup`, `menu`, `busy`, `delete-confirm`, `form-permanent`,
     `review`, `console`; new: `hosts` (one host on), `remote` ("MicroVMs on
     workshop"), `duplicate`.
   - Recordings: `rec-start`, `rec-create`, `rec-permanent`; new: `rec-remote`
     (`h`, `space`, `enter`, a console there).
   - Removed: `assist.png`, `rec-assist.*`.
   - A new `docs/capture-stage.sh` stages the sandbox from inside;
     `docs/capture.sh`, which stages the owner's desktop, goes; `AGENTS.md`
     "Retaking the captures" is rewritten for the sandbox.
   → verify by looking at each still and frame sheet; `docs/img` under 8 MB
   Deps: 1
   Traps: touch no other VM; no login, key or token goes into the sandbox; the
   permanent VM is written to the sandbox's own `apps.nix` and never applied.
3. `docs/index.md`: a "Your other machines" part; the buttons, the footer and
   `d` in "What it does" and the tour; how the pictures were made. `README.md`
   pictures. → verify by `nix flake check` and the O3 table
   Deps: 2
   Traps: never the words of the `pacman` check; alt text on every picture.
4. `manifest.json`: version 1.1.0. → verify by
   `jq -r .version result/manifest.json` after `nix build`
   Deps: 3
   Traps: none.

## Post-merge

1. Tag the merge commit and release v1.1.0 with the news text; check that the
   site shows the new pictures.
2. Post the text below in nixarchy's discussions, category Announcements, from
   the owner's account. Pictures by their public address,
   `https://olafkfreund.github.io/nixarchy-microvm/img/<name>.png`; the
   recording as a picture that links to its MP4 there.

### The news post

Title: **MicroVMs 1.1: your other machines in the same list, and a panel you can use with the mouse**

> The MicroVMs plugin has its first big update since 1.0. Click the glyph in the
> bar, or press `Super+Alt+V` if you set that key.
>
> ## See the VMs on your other machines
>
> Press `h`, turn on a host from your `~/.ssh/config` with `space`, and press
> `enter`. The same list now shows that machine's VMs. `enter` opens a console
> there, `l` follows a log.
>
> (picture: remote.png)
>
> - The list contacts only a host you turned on **and** picked, and only while
>   the panel is open. A console or log is its own terminal and stays open until
>   you close it.
> - It uses your own `ssh`, never forwards your agent, and insists on a known
>   host key.
> - **No changes from here yet.** You cannot create, start, stop or delete a VM
>   on another machine from the panel.
>
> (picture linking to rec-remote.mp4)
>
> ## Easier to use
>
> - Every step of a form has a button, so the mouse can finish a job.
> - The line under the list names the keys for the VM you are on.
> - `d` opens the form filled in with an existing VM's settings.
> - `Y` copies the SSH command of a running permanent VM made here with a port
>   and a key.
> - `z` hides stopped VMs, `n` sorts by name.
> - The dimmed text is easier to read on every theme nixarchy ships.
>
> (pictures: menu.png, duplicate.png)
>
> ## Fixed
>
> - On a current nixarchy, a VM gets only the signing agents you picked for that
>   start.
> - A read-only share is always written as read-only.
> - An edit is refused if the VM's line changed since you opened the form.
> - The `l` (log) and `X` (give up on a stuck change) keys work.
>
> ## Before you try it
>
> - `ssh HOST` must work without asking for a password. The other machine needs
>   nixarchy, and `sh` or `bash` as your login shell.
> - If your SSH configuration has `UserKnownHostsFile /dev/null`, ssh saves no
>   keys, and a host whose key is not saved elsewhere is refused. The guide shows
>   two ways out.
> - Not tried yet: hardware security keys.
>
> Update the flake input and rebuild, or run
> `omarchy plugin update nixarchy.microvm`. The pictures are on
> [the showcase](https://olafkfreund.github.io/nixarchy-microvm/), everything else
> is in [the manual](https://olafkfreund.github.io/nixarchy-microvm/usage/).

## Tests

`node tests/run.js`, `nix flake check`, `nix flake check --all-systems
--no-build`, `omarchy plugin validate` on a fresh clone: all pass.

## Rollback

Revert the merge. The release can be deleted and the post edited or deleted.

## Deviations

- Step 2: `docs/_config.yml` changes too: it named `capture.sh`, and the sidebar
  gets "Your other machines".
- Step 2: `busy` shows a refused start during a stop, not during a build. A stop
  takes long in the sandbox, a build does not.
- Step 2: the form's AI field is visible in some pictures, because the sandbox's
  default agent is set to claude. It has no login and was not used.
- After the diff review: a machine name is gone from Design, and the news post
  says more exactly which hosts are refused. No decision changed.

## Evidence

- 1: `node tests/run.js` → 276 passed
- 1 red: `node tests/run.js` → 1 failed: remoteProblem still said "run ssh box in a terminal"
- O1: `node o1.js` (the plugin's own connect against a throwaway sshd, `UserKnownHostsFile /dev/null`) → no key: refused; after `ssh box`: still refused; key in the system-wide file: connected; another key there: "Its host key has changed"
- 2: `ls docs/img` → 10 stills and 4 recordings (MP4 and WebM), 2.2 MB; all taken on 2026-12-30 in the sandbox VM `shots`, since removed; every still and a frame sheet of every recording looked at
- 2: `shellcheck docs/capture-stage.sh` → clean; the final script staged a fresh sandbox to the end, and refuses on a real desktop
- 3: `jekyll build -s docs` → built; every picture and video address resolves, `#host-keys` exists; the page rendered in Chromium and read
- 3: `nix flake check` → all checks passed
- 4: `jq -r .version result/manifest.json` → 1.1.0
- O2: `the take table below` → every file has its take; only `demo-*`, `workshop` and `attic` appear
- O3: `the table below` → every feature has its place in all three

| Feature | Showcase | README | Guide |
|---|---|---|---|
| #73 only the picked signing agents | `docs/index.md:132` | `README.md:182` | `docs/usage.md:373` |
| #73 shares read-only unless `:rw` | `docs/index.md:102` | `README.md:51` | `docs/usage.md:466` |
| #75 a button for every step | `docs/index.md:68` | `README.md:89` | `docs/usage.md:113` |
| #75 key line for the row | `docs/index.md:69` | `README.md:90` | `docs/usage.md:113` |
| #75 duplicate | `docs/index.md:135` | `README.md:113` | `docs/usage.md:274` |
| #75 `z` and `n` | `docs/index.md:70` | `README.md:125` | `docs/usage.md:286` |
| #75 `Y` | `docs/index.md:71` | `README.md:115` | `docs/usage.md:291` |
| #77 other hosts | `docs/index.md:160` | `README.md:200` | `docs/usage.md:303` |
| #78 host keys | `docs/index.md:188` | `README.md:211` | `docs/usage.md:330` |

Every take is a full-screen capture (1280x800) in the sandbox VM `shots` on
2026-12-30, times in UTC, cropped afterwards. Each recording gave one MP4 and one
WebM.

| File in `docs/img` | Take |
|---|---|
| `delete-confirm.png`, `hosts.png`, `remote.png`, `popup.png` | 21:02: `x` on demo-python; `h`, `space`; `enter` on workshop; the bar popup |
| `form-permanent.png`, `review.png` | 21:06: `c`, Kind flipped, demo-server; `enter` |
| `menu.png`, `duplicate.png` | 21:08: the menu; `d` on demo-python |
| `console.png` | 21:11: `enter` on demo-shell |
| `busy.png` | 21:12: `s` on demo-shell while demo-python stops |
| `rec-remote.mp4`, `rec-remote.webm` | 21:13: `h` to a console on workshop; waits cut |
| `rec-start.mp4`, `rec-start.webm` | 21:13: `s` on demo-shell in the popup |
| `rec-permanent.mp4`, `rec-permanent.webm` | 21:14: demo-server, form to pending apply |
| `rec-create.mp4`, `rec-create.webm` | 21:15: demo-new from the node template; end cut |

## Review triage

- codex r1: 6 findings
- codex r1 F1 [blocker] no demonstrated capture environment => fixed (plan/2026-12-30-78-december-showcase.md, Design "Pictures": tried end to end; one host on, not two)
- codex r1 F2 [blocker] O2 contradicted by the kept assist media, console.png missing => fixed (plan/2026-12-30-78-december-showcase.md, step 2)
- codex r1 F3 host key advice promises more than its check => fixed (plan/2026-12-30-78-december-showcase.md, Design "Host keys" and O1)
- codex r1 F4 the post mixes list reads with console logins, and promises a next release => fixed (plan/2026-12-30-78-december-showcase.md, news post)
- codex r1 F5 O3 has no check for all three documents => fixed (plan/2026-12-30-78-december-showcase.md, O3)
- codex r1 F6 release and post details missing => fixed (plan/2026-12-30-78-december-showcase.md, O4 and Post-merge)
- codex-diff r1: 8 findings
- codex-diff r1 F1 [blocker] the staging script's guard can admit a real desktop => fixed (docs/capture-stage.sh)
- codex-diff r1 F2 the guide forgets GlobalKnownHostsFile => fixed (docs/usage.md)
- codex-diff r1 F3 the guide forgets HostKeyAlias => fixed (docs/usage.md)
- codex-diff r1 F4 two table rows and `Y` had no real showcase text => fixed (docs/index.md)
- codex-diff r1 F5 a machine name in the plan => fixed (plan/2026-12-30-78-december-showcase.md)
- codex-diff r1 F6 a failed command on the second host went unnoticed => fixed (docs/capture-stage.sh)
- codex-diff r1 F7 turning a host on does not show it => fixed (docs/index.md)
- codex-diff r1 F8 no per-file table of takes => fixed (plan/2026-12-30-78-december-showcase.md)
