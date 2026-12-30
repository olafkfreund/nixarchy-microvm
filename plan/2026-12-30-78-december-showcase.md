---
status: draft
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
  - docs/capture.sh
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
- **O2.** Every picture and recording on the showcase shows the current look,
  and none shows a real host name, file or window of the owner's.
- **O3.** The showcase, README and guide describe what the three releases added.
- **O4.** The plugin is released as 1.1.0.
- **O5.** A news post with pictures is on nixarchy's discussions page.

## Design

**Host keys.** The plugin keeps insisting on a known key. The message becomes
"Its host key is not saved on this machine; see Host keys in the guide". The
guide gets a "Host keys" part with two ways: `ssh HOST` once, and, when the
configuration has `UserKnownHostsFile /dev/null`, `programs.ssh.knownHosts` in
the NixOS configuration, which ssh reads whatever that line says (tried on both
hosts). Rejected: accepting a new key by itself (a stranger's machine would be
trusted unseen); a key file of the plugin's own (a second list to keep right).

**Pictures.** Taken in a `nixarchy-desktop` sandbox VM, not on the owner's
desktop. It is the stock desktop, an agent may drive it without a dialog, and
nothing private is in it. Inside it: this branch's build, `demo-*` VMs, and a
host with an invented name, `workshop`, which is a second sshd in the same
guest under another user with its own `demo-*` VMs. Nested virtualisation is on
here. The page's last paragraph says how the pictures were made. If the sandbox
cannot run the plugin or its VMs, stop and ask: the owner's desktop then needs
somebody at the keyboard and must not show the real host list.

**Version.** 1.1.0: new features, nothing removed.

**Risks.** The sandbox renders in software, so recordings may be less smooth.
`docs/img` must stay under 8 MB (4.9 MB now).

## Done when

| Outcome | Proven by | When |
|---|---|---|
| O1 the host key advice works | Node test; the guide's second way tried against a throwaway sshd | pre-merge |
| O2 current pictures, nothing private | every still and a frame sheet of every recording looked at | pre-merge |
| O3 the three releases are described | read of the built page; key-table test | pre-merge |
| O4 released as 1.1.0 | `gh release view v1.1.0` | post-merge |
| O5 the news post is up with working pictures | the discussion opened in a browser | post-merge |

## Steps

1. `Model.js` `remoteProblem`: the new message. `docs/usage.md`: "Host keys"
   under "VMs on another host", and the row in the troubleshooting table;
   `README.md` "Remote hosts" points there. → verify by `node tests/run.js`
   (test first, red), and one run with `UserKnownHostsFile /dev/null` and the key
   in the system-wide file
   Deps: none
   Traps: no real host name anywhere.
2. Pictures, in the sandbox VM `shots` (created and removed by me).
   - Retake: `popup`, `menu`, `busy`, `delete-confirm`, `form-permanent`,
     `review`, `assist` where the look changed, and the four recordings.
   - New: `hosts` (the host list, two on), `remote` ("MicroVMs on workshop"),
     `duplicate`, and `rec-remote` (`h`, `space`, `enter`, a console there).
   - `docs/capture.sh` learns to stage `workshop`, only inside the sandbox;
     `AGENTS.md` "Retaking the captures" says so.
   - `assist` needs a signed-in agent, which the sandbox has not. It keeps its
     old pictures; its caption says they show 1.0.
   → verify by looking at each still and frame sheet; `docs/img` under 8 MB
   Deps: 1
   Traps: touch no other VM; no login or key is copied into the sandbox.
3. `docs/index.md`: a "Your other machines" part; the buttons, the footer and
   `d` in "What it does" and the tour; "driven from the keyboard" becomes true
   for the mouse too; the closing paragraph. `README.md` pictures.
   → verify by `nix flake check` and reading the page
   Deps: 2
   Traps: never the words of the `pacman` check; alt text on every picture.
4. `manifest.json`: version 1.1.0. → verify by `nix flake check`
   Deps: 3
   Traps: none.

## Post-merge

1. Tag and release v1.1.0 with the news text; check that the site shows the
   new pictures.
2. Post the text below in nixarchy's discussions, category Announcements, as
   the owner's account. Then open it and check every picture and link.

### The news post

Title: **MicroVMs 1.1: your other machines in the same list, and a panel you can use with the mouse**

> The MicroVMs plugin has its first big update since 1.0. Press
> `Super+Alt+V`, or click the glyph in the bar.
>
> ## See the VMs on your other machines
>
> Press `h`, turn on a host from your `~/.ssh/config`, and press `enter`. The
> same list now shows that machine's VMs. `enter` opens a console there, `l`
> follows a log.
>
> (picture: remote)
>
> - Only a host you turned on **and** picked is contacted, and only while the
>   panel is open.
> - It uses your own `ssh`, never forwards your agent, and insists on a known
>   host key.
> - **Looking only, for now.** You cannot start, stop or change anything on
>   another machine yet. That is next.
>
> (recording: rec-remote)
>
> ## Easier to use
>
> - Every step of a form has a button, so the mouse can finish a job.
> - The line under the list names the keys for the VM you are on.
> - `d` makes a new VM with the settings of an old one.
> - `Y` copies the SSH command of a permanent VM.
> - `z` hides stopped VMs, `n` sorts by name.
> - Small text is readable on every theme nixarchy ships.
>
> (pictures: menu, duplicate)
>
> ## Fixed
>
> - A VM gets only the signing agents you picked for that start.
> - A read-only share is always written as read-only.
> - An edit is refused if the VM's line changed since you opened the form.
> - The `l` and `X` keys work; before, they never reached the plugin.
>
> ## Before you try it
>
> - `ssh HOST` must work without a password prompt, and the other machine needs
>   nixarchy, with `sh` or `bash` as your login shell.
> - If your SSH configuration has `UserKnownHostsFile /dev/null`, every host is
>   refused until its key is in `programs.ssh.knownHosts`. The guide shows how.
> - Not tried yet: hardware security keys.
>
> Update the flake input and rebuild, or run `omarchy plugin update nixarchy.microvm`. The
> pictures are on [the showcase](https://olafkfreund.github.io/nixarchy-microvm/),
> everything else is in [the manual](https://olafkfreund.github.io/nixarchy-microvm/usage/).

## Tests

`node tests/run.js`, `nix flake check`, `nix flake check --all-systems
--no-build`, `omarchy plugin validate` on a fresh clone: all pass.

## Rollback

Revert the merge. The release can be deleted and the post edited or deleted.

## Deviations

None yet.

## Evidence

## Review triage
