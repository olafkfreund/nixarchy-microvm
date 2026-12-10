const { test, eq, ok, Model } = require("../harness.js")

// As `nixarchy vm help` prints it today (nixarchy#2121).
const BASE = "  nixarchy vm run [--detach] <name>\n  nixarchy vm console <name>\n  nixarchy vm set-template <name> <t>\n"
const FORCE = BASE + "  nixarchy vm stop [--force] <name>\n                                  Ask a running VM to shut down (resent for\n"
const SAME_LINE = BASE + "  nixarchy vm stop [--force] <name>  Ask a running VM to shut down\n"
const OLD = BASE + "  nixarchy vm stop <name>\n"
const USAGE = "usage: nixarchy-pkg opt replace <path> <nix-value>"

test("upstreamFeatures detects stop --force, and the verdict does not depend on it", () => {
  eq(Model.upstreamFeatures(FORCE).forceStop, true)
  eq(Model.upstreamFeatures(SAME_LINE).forceStop, true)
  eq(Model.upstreamFeatures(OLD).forceStop, undefined)
  eq(Model.upstreamFeatures("  nixarchy vm stop [--force] <name>x\n").forceStop, undefined)
  eq(Model.upstreamVerdict(FORCE, USAGE, true), Model.upstreamVerdict(OLD, USAGE, true))
})

test("forceStopVmArgv builds the argv or refuses", () => {
  eq(Model.forceStopVmArgv("t1"), ["nixarchy-vm", "stop", "--force", "t1"])
  for (const bad of ["", "-x", "a b", "--force", null, undefined]) eq(Model.forceStopVmArgv(bad), null)
})

test("continueAfter marks only the 90 s timeout", () => {
  const wait = { kind: "wait", then: "stream", name: "t1", since: 0, resent: true, afterGen: 0 }
  const timeout = Model.continueAfter(wait, { type: "tick", listOk: true, listGen: 1, stopped: false, listed: true, now: 90000 })
  eq(timeout.do, "fail")
  eq(timeout.timedOut, true)
  const gone = Model.continueAfter(wait, { type: "tick", listOk: true, listGen: 1, stopped: true, listed: false, now: 1000 })
  eq(gone.do, "fail")
  eq(gone.timedOut, undefined)
  eq(Model.continueAfter({ kind: "wait", name: "t1" }, { type: "exit", ok: false }).timedOut, undefined)
})

test("forceStopOffer offers only after a disposable VM's own stop failed", () => {
  const base = { key: "disposable:t1", forceStop: true }
  const wait = { kind: "wait", then: "rm", name: "t1" }
  eq(Model.forceStopOffer(Object.assign({}, base, { verb: "stopping", next: null })), "t1")
  eq(Model.forceStopOffer(Object.assign({}, base, { verb: "restarting", next: Object.assign({}, wait, { then: "stream" }) })), "t1")
  eq(Model.forceStopOffer(Object.assign({}, base, { verb: "deleting", next: wait })), "t1")
  eq(Model.forceStopOffer(Object.assign({}, base, { verb: "stopping", timedOut: true })), "t1")
  const none = [
    { verb: "deleting", next: null },                                   // rm failed
    { verb: "restarting", next: { kind: "last", name: "t1" } },         // run failed
    { verb: "deleting", next: { kind: "last", name: "t1" } },           // rm failed after the wait
    { verb: "restarting", next: Object.assign({}, wait, { resending: true }) }, // a resend keeps waiting
    { verb: "starting", next: null },
    { verb: "stopping", abandoned: true },
    { verb: "stopping", timedOut: true, abandoned: true },
    { verb: "stopping", forceStop: false },
    { verb: "stopping", forceStop: undefined },
    { verb: "stopping", key: "permanent:t1" },
    { verb: "stopping agent VMs", key: "" },
    { verb: "stopping", key: "disposable:-x" }
  ]
  for (const extra of none) eq(Model.forceStopOffer(Object.assign({}, base, extra)), null, JSON.stringify(extra))
  eq(Model.forceStopOffer(null), null)
})

test("forceStopMessage names the VM and the data loss", () => {
  const m = Model.forceStopMessage("t1")
  ok(m.indexOf("t1 did not stop") === 0)
  ok(/without a guest shutdown/.test(m))
  ok(/unsaved data in the VM is lost/.test(m))
})
