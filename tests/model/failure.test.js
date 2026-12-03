const { test, eq, ok, Model } = require("../harness.js")

const PKG = "/home/user/.config/omarchy/plugins/nixarchy.pkg/bin/nixarchy-pkg"

test("notifyArgv uses fixed text, critical failures and an optional start action", () => {
  const start = ["notify-send", "-a", "MicroVMs"]
  const critical = start.concat(["-u", "critical"])
  const started = { kind: "started", name: "t1", stdout: "command output" }
  eq(Model.notifyArgv(started, true), ["timeout", "300"].concat(start, ["--wait", "-A", "console=Open console", "t1 is running"]))
  eq(Model.notifyArgv(started, false), start.concat(["t1 is running"]))
  eq(Model.notifyArgv({ kind: "startFailed", name: "t1", code: 3, stderr: "command output" }, true),
    critical.concat(["t1 failed to start (exit 3)"]))
  eq(Model.notifyArgv({ kind: "startFailed", name: "t1", code: "command output" }, true),
    critical.concat(["t1 failed to start (exit ?)"]))
  eq(Model.notifyArgv({ kind: "deleteTimeout", name: "t1" }, true),
    critical.concat(["t1 did not stop within 90 s; nothing was deleted"]))
  eq(Model.notifyArgv({ kind: "unitFailed", name: "p1" }, true), critical.concat(["p1 failed"]))
  eq(Model.notifyArgv({ kind: "started", name: "--help" }, true), null)
  eq(Model.notifyArgv({ kind: "unknown", name: "t1" }, true), null)
})

test("newlyFailed only reports transitions after a successful baseline read", () => {
  const before = [{ name: "p1", active: "active" }, { name: "p2", active: "failed" }]
  const after = [{ name: "p1", active: "failed" }, { name: "p2", active: "failed" }]
  eq(Model.newlyFailed(null, null), [])
  eq(Model.newlyFailed(null, after), [])
  eq(Model.newlyFailed(before, after), ["p1"])
  eq(Model.newlyFailed(after, after), [])
})

test("commandName names the command a user would recognise (#23)", () => {
  eq(Model.commandName(["systemctl", "start", "microvm@p1.service"]), "systemctl")
  eq(Model.commandName(["/run/current-system/sw/bin/systemctl"]), "systemctl")
  // nixarchy.pkg's adapter is not on PATH and is run by its full store path.
  eq(Model.commandName([PKG, "opt", "set"]), "nixarchy-pkg")
  eq(Model.commandName(null), "")
  eq(Model.commandName([]), "")
})

test("processFailure says why, preferring the writer's own words (#23)", () => {
  // A command that never ran has no output to read, so reason carries it.
  eq(Model.processFailure({ verb: "creating", key: "p1", command: "nixarchy-service-enable", reason: "did not start" }),
    "creating p1: nixarchy-service-enable did not start")

  // A writer refusal at exit 0 is what the user did, so it wins.
  eq(Model.processFailure({ verb: "creating", key: "p1", code: 0, stdout: JSON.stringify({ ok: false, error: "p1 is already in apps.nix -- remove it first" }) }),
    "p1 is already in apps.nix -- remove it first")

  // Otherwise the last real error line from the output.
  eq(Model.processFailure({ verb: "creating", key: "p1", code: 1, stderr: "+ set -x\nerror: no such template\n" }),
    "no such template")

  // Nothing to read: name the verb, the subject and the code.
  eq(Model.processFailure({ verb: "creating", key: "p1", code: 3 }), "creating p1 failed (exit 3)")
  eq(Model.processFailure({ verb: "stopping", code: 1 }), "stopping failed (exit 1)")
  eq(Model.processFailure({}), "the command failed (exit ?)")
})

test("workingText offers the escape only when it is offered (#23)", () => {
  eq(Model.workingText({}), "working…")
  eq(Model.workingText({ verb: "creating" }), "working… creating")
  eq(Model.workingText({ verb: "creating", key: "p1" }), "working… creating p1")
  eq(Model.workingText({ verb: "creating", key: "p1", escapable: true }), "working… creating p1 — X gives up")
  ok(Model.workingText({ verb: "creating", key: "p1", escapable: false }).indexOf("X gives up") === -1)
})

test("staleList names the degraded reads, in a fixed order (#23)", () => {
  eq(Model.staleList({}), [])
  eq(Model.staleList(null), [])
  eq(Model.staleList({ units: true }), ["units"])
  eq(Model.staleList({ help: true, units: true, pending: true }), ["units", "pending", "help"])
  eq(Model.staleList({ pending: true, help: true }), ["pending", "help"])
  eq(Model.staleList({ vms: true, units: true }), ["vms", "units"])
})

test("probeStale re-probes on a schedule, not on every open (#23)", () => {
  const now = 1700000000000
  ok(Model.probeStale(now, 0), "never probed")
  ok(Model.probeStale(now, null), "no timestamp")
  ok(!Model.probeStale(now, now - 9 * 60000), "nine minutes is fresh")
  ok(Model.probeStale(now, now - 600000), "ten minutes exactly is stale")
  ok(Model.probeStale(now, now - 600001), "ten minutes and a millisecond")
})

test("a failed list keeps its rows and says why (B2)", () => {
  eq(Model.listFailure("nixarchy-vm: boom\n", 2), "boom")
  eq(Model.listFailure("", 3), "exit 3")
  eq(Model.summaryText([], true, "boom"), "VM list failed: boom")
  eq(Model.summaryText([], true, "boom", "update nixarchy"), "update nixarchy")
  eq(Model.summaryText([], false, "boom", "update nixarchy"), "nixarchy-vm not found")
  eq(Model.summaryText([], false), "nixarchy-vm not found")
  eq(Model.summaryText([], true), "No VMs")
  eq(Model.summaryText([], true, ""), "No VMs")
  const s = { everLoaded: true, reachable: true, showStopped: true, listError: "boom" }
  eq(Model.emptyText(s), "VM list failed: boom")
  eq(Model.emptyText(Object.assign({}, s, { upstreamError: "update nixarchy" })), "update nixarchy")
  eq(Model.emptyText(Object.assign({}, s, { upstreamError: "update nixarchy", filtered: true })), "Nothing matches that filter")
  eq(Model.emptyText(Object.assign({}, s, { upstreamError: "update nixarchy", reachable: false })), "nixarchy-vm is not on PATH")
  eq(Model.emptyText(Object.assign({}, s, { upstreamError: "update nixarchy", everLoaded: false })), "Loading…")
  eq(Model.emptyText(Object.assign({}, s, { filtered: true })), "Nothing matches that filter")
  eq(Model.emptyText(Object.assign({}, s, { reachable: false })), "nixarchy-vm is not on PATH")
  eq(Model.emptyText(Object.assign({}, s, { everLoaded: false })), "Loading…")
})
