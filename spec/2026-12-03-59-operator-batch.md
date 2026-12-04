---
status: approved
issue: 59
intent: intent/2026-12-03-59-operator-batch.md
---

# Spec: Stop the current agent-owned VM batch from the plugin

## Design

An exact successful CLI help probe enables Shift+S in the normal list mode. The shared view uses the existing confirmation with Cancel selected. Accepting calls the host's `nixarchy-vm stop-agents` once through the shared operation gate. The CLI selects all current running agent-owned disposable VMs at invocation. The panel passes it zero names or authority fields. It reports the result and refreshes both list surfaces.

## Alternatives rejected

Per-row dispatch could stop a VM whose launch changed after selection. Passing the displayed owner as authority would bypass the host's selection boundary.

## Risks

A stale help result or two confirmations could dispatch the action twice. Check capability and the shared lock again at confirmation. Surface nonzero exits without retry.

## Verification

Test help compatibility, reserved keys, the literal command vector, cancellation and a successful confirmed invocation on both surfaces. No guest state changes in the offscreen fixture.
