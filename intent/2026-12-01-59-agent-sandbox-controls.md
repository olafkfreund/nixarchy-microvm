---
status: draft
issue: 59
author: olafkfreund
---

# Intent — Agent sandbox controls in the MicroVM plugin

## Problem

The MicroVM plugin manages permanent machines and disposable VMs in the same list. Its permanent share form still warns about sharing the entire home directory, and users cannot manage the planned disposable shares, scoped credentials, agent forwarding, or agent-owned VMs from the plugin.

## Proposed outcome

- Shares default to read-only for permanent and disposable VMs. Users can request write-through explicitly. The plugin refuses whole-home and protected credential paths, and supported share snippets still round-trip through the editor.
- Users can name the environment variables to fill at create time and select a supported 1Password or file source. The plugin never displays or stores credential values.
- Users can opt in to agent forwarding at launch and see when it is active.
- Agent-owned VMs display their owner and can be filtered with `/agent`. The list offers a key to stop the agent-owned VMs while leaving other VMs running.
- The README and usage guide explain what the VM can protect, including the limits of handing a credential or an agent socket to a guest.

## Affected users and systems

The Omarchy bar popup and keyboard menu, the Nix snippet editor for permanent machines, and the installed `nixarchy vm` CLI for disposable VMs. Users on older hosts retain the operations their installed versions support.

## Constraints

- Introduce controls only after their corresponding upstream changes ship. Detect support at runtime. Shares depend on olafkfreund/nixarchy#2024 and olafkfreund/nixarchy#2025, credentials on olafkfreund/nixarchy#2026, forwarding on olafkfreund/nixarchy#2027, and agent ownership on olafkfreund/nixarchy#2029.
- Refuse the whole home directory, `~/.ssh`, `~/.gnupg`, `~/.config/op`, and `/run/agenix` as share sources. Keep upstream validation in effect.
- Use the existing CLI and configuration writer boundaries and keep changes serialized across both plugin surfaces. Agent suggestions and presets must not grant credential or forwarding access.

## Open questions

None.
