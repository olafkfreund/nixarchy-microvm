const { test, eq, Model } = require("../harness.js")

const ok = { build_ms: 45, start_ms: 230, source: "prebuilt", at: 1796313861 }

test("parseTiming keeps only the known shape", () => {
  eq(Model.parseTiming(ok), { buildMs: 45, startMs: 230, source: "prebuilt" })
  eq(Model.parseTiming({ build_ms: 7051, start_ms: null, source: "flake" }), { buildMs: 7051, startMs: null, source: "flake" })
  for (const bad of [
    undefined, null, "fast", [], {},
    { build_ms: "45", start_ms: 1, source: "prebuilt" },
    { build_ms: -1, start_ms: 1, source: "prebuilt" },
    { build_ms: 1e9, start_ms: 1, source: "prebuilt" },
    { build_ms: Infinity, start_ms: 1, source: "prebuilt" },
    { build_ms: NaN, start_ms: 1, source: "prebuilt" },
    { build_ms: 1, start_ms: Infinity, source: "prebuilt" },
    { build_ms: 1, start_ms: "2", source: "prebuilt" },
    { build_ms: 1, source: "prebuilt" },            // start_ms missing, not null
    { build_ms: 1, start_ms: 1, source: "cache" },
    { build_ms: 1, start_ms: 1, source: "<b>x</b>" }
  ]) eq(Model.parseTiming(bad), null, JSON.stringify(bad))
})

test("parseVmList carries timing, and an overflowing number is dropped", () => {
  eq(Model.parseVmList(JSON.stringify([{ name: "a", template: "shell", running: true, timing: ok }]))[0].timing,
    { buildMs: 45, startMs: 230, source: "prebuilt" })
  eq(Model.parseVmList(JSON.stringify([{ name: "a", template: "shell", running: true }]))[0].timing, null)
  // JSON.parse turns 1e400 into Infinity.
  eq(Model.parseVmList('[{"name":"a","template":"shell","running":true,"timing":{"build_ms":1e400,"start_ms":null,"source":"flake"}}]')[0].timing, null)
})

test("timingText and slowStartText", () => {
  eq(Model.timingText({ buildMs: 45, startMs: 255, source: "prebuilt" }), "last start 0.3 s · prebuilt")
  eq(Model.timingText({ buildMs: 7051, startMs: 230, source: "flake" }), "last start 7.3 s · flake")
  eq(Model.timingText({ buildMs: 7051, startMs: null, source: "flake" }), "last start 7.1 s · flake")
  eq(Model.timingText({ buildMs: 120000, startMs: 0, source: "flake" }), "last start 120 s · flake")
  eq(Model.timingText(null), "")
  eq(Model.slowStartText({ buildMs: 45, startMs: 255, source: "prebuilt" }), "")
  eq(Model.slowStartText({ buildMs: 7051, startMs: 230, source: "flake" }), "last start 7.3 s · flake")
  eq(Model.slowStartText(null), "")
})

test("rowRecord carries both texts, empty for permanent rows and unrun VMs", () => {
  const vms = Model.parseVmList(JSON.stringify([
    { name: "fast", template: "shell", running: true, timing: ok },
    { name: "slow", template: "shell", running: false, timing: { build_ms: 7051, start_ms: 230, source: "flake" } },
    { name: "new", template: "shell", running: false, timing: null }
  ]))
  const permanent = Model.permanentRows([{ name: "service", active: "active" }], [])
  const rows = Model.rowsFor(Model.disposableRows(vms).concat(permanent)).map(Model.rowRecord)
  const row = (kind, name) => Model.rowByName(rows, kind, name)
  eq([row("disposable", "fast").timingText, row("disposable", "fast").slowStartText], ["last start 0.3 s · prebuilt", ""])
  eq([row("disposable", "slow").timingText, row("disposable", "slow").slowStartText], ["last start 7.3 s · flake", "last start 7.3 s · flake"])
  eq([row("disposable", "new").timingText, row("disposable", "new").slowStartText], ["", ""])
  eq([row("permanent", "service").timingText, row("permanent", "service").slowStartText], ["", ""])
})
