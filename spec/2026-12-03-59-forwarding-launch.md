---
status: approved
issue: 59
intent: intent/2026-12-03-59-forwarding-launch.md
---

# Spec: Opt into signing-agent forwarding for one VM launch

Detect the exact run usage line in the existing side-effect-free
`nixarchy-vm help` operation. Expose a stopped disposable VM action when either
forwarding lane is supported. Open a one-launch choice with both supported
lanes unchecked. A human chooses SSH and GPG independently, then starts the
VM. Keep authorization and socket validation in the installed CLI. Pass
selected supported flags before the VM name as an argument vector.

Read the active lanes from `nixarchy-vm list --json`. Preserve only known,
distinct lane names in canonical order and display them on the disposable
row. A stopped VM or older CLI reports no active lanes. Keep ordinary Start,
Enter, restart, create, presets and agent replies on their existing argv.

Exercise CLI help parsing, malformed lane lists, old-runtime fallback,
and exact plain and opted-in launch argv. Exercise cancel and fresh opening
without persisted choices. Run the packaged plugin's existing checks.
