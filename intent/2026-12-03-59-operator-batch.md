---
status: approved
issue: 59
author: codex
---

# Intent: Stop the current agent-owned VM batch from the plugin

## Problem

The operator can identify agent-owned disposable VMs in the plugin. Stopping them currently requires opening the stop action on each row.

## Proposed outcome

One shortcut on either plugin surface opens a confirmation. Confirming runs the guarded host batch and refreshes inventory. Canceling leaves the guests alone.

## Affected users and systems

The Nixarchy MicroVM list in the menu and bar popup, when the host CLI supplies the operator batch command.

## Constraints

The command alone selects and authorizes its targets with the host's lifecycle state. The panel preserves regular stop, older CLIs and agent assistance.

## Open questions

None.
