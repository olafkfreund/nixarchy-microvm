---
status: approved
issue: 59
---

# Intent: Opt into signing-agent forwarding for one VM launch

The shares and secrets form shipped in #60. The plugin still lacks a way to
opt into the host's signing agents for one disposable launch and show which
lanes are active.

Expose that choice only when the installed CLI supports it. An ordinary
launch should preserve the current default. The active row should reflect
what the CLI reports. Agent-owned VM presentation and the human batch stop
depend on their own lifecycle contracts.
