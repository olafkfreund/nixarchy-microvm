const { test, eq, ok, Model, LIST_JSON, UNITS_JSON, PATH, APPS_NIX, PENDING_JSON } = require("../harness.js")

const disposable = () => Model.disposableRows(Model.parseVmList(LIST_JSON))
const permanent = () => Model.permanentRows(Model.parseUnits(UNITS_JSON), Model.parseMachineLines(APPS_NIX), Model.parsePending(PENDING_JSON))

test("glyphLabel hides only the count and shows pending work alongside a build", () => {
  eq(Model.glyphLabel({ running: 2, showCount: true }), "2")
  eq(Model.glyphLabel({ running: 0, showCount: true }), "")
  eq(Model.glyphLabel({ running: 2, showCount: true, pending: true }), "2•")
  eq(Model.glyphLabel({ running: 2, showCount: false, pending: true }), "•")
  eq(Model.glyphLabel({ running: 2, showCount: false }), "")
  eq(Model.glyphLabel({ running: 2, showCount: true, streaming: true }), "…")
  eq(Model.glyphLabel({ running: 2, showCount: false, streaming: true, pending: true }), "…•")
})

test("disposableRows: kind, state ownership, runtime from the lock", () => {
  const rows = disposable()
  eq(rows.map(r => [r.key, r.kind, r.ownership, r.runtime, r.template]), [
    ["disposable:alice", "disposable", "state", "stopped", "shell"],
    ["disposable:bob", "disposable", "state", "running", "python"]
  ])
})

test("permanentRows joins units and apps.nix lines by name, three axes apart", () => {
  const rows = permanent()
  const by = {}
  for (const r of rows) by[r.name] = r
  // p1: our line and a running unit, queued for apply.
  eq([by.p1.runtime, by.p1.pending], ["running", true])
  // p2 and p3: units only, declared somewhere we cannot edit.
  eq([by.p2.ownership, by.p2.runtime], ["flake", "failed"])
  eq([by.p3.ownership, by.p3.runtime, by.p3.pending], ["flake", "stopped", false])
  // p4: our marker, not our grammar; no unit yet.
  eq([by.p4.ownership, by.p4.runtime], ["managed-unsupported", "none"])
  ok(!("p5" in by))
  eq(Model.permanentRows([], [], null), [])
})

test("permanentRows keeps only confirmed removals without an apps.nix line", () => {
  const pending = Model.parsePending(JSON.stringify({ ok: true, changes: [
    { marker: "opt:" + PATH + "p1", change: "removed" },
    { marker: "opt:" + PATH + "p2", change: "removed" },
    { marker: "opt:" + PATH + "p5", change: "removed" },
    { marker: "opt:" + PATH + "p6", change: "added" }
  ] }))
  const rows = Model.permanentRows(Model.parseUnits(UNITS_JSON), Model.parseMachineLines(APPS_NIX), pending)
  const by = Object.fromEntries(rows.map(r => [r.name, r]))
  eq(rows.filter(r => r.name === "p5").length, 1)
  eq([by.p5.ownership, by.p5.runtime, by.p5.pending], ["removed", "none", true])
  eq([by.p2.ownership, by.p2.runtime, by.p2.pending], ["removed", "failed", true])
  eq(by.p3.ownership, "flake")
  eq(by.p1.ownership, "managed") // the line still exists
  ok(!by.p6)
  eq(Model.listActions({ upstreamOk: true, pkgScript: "/pkg" }, Model.counts([by.p5])).apply, true)
})

test("removed ownership takes precedence in status, reasons, and subtitles", () => {
  const removed = Model.permanentRows([], [], { machines: { p5: "removed" } })[0]
  eq(Model.statusText(removed), "removed, pending apply")
  eq(Model.rowsFor([removed])[0].subtitle, "permanent")
  for (const verb of ["console", "start", "stop", "restart", "edit", "remove", "logs", "copy"])
    eq(Model.hiddenReason(removed, { upstreamOk: true }, verb), "removed, pending apply")
  for (const [ownership, label, reason] of [
    ["flake", "declared in your flake", "declared in your flake; edit it there"],
    ["managed-unsupported", "apps.nix, edited by hand", "this line was edited by hand; edit it in apps.nix"],
    ["managed", "", ""],
    ["removed", "", "removed, pending apply"]
  ]) {
    const row = Object.assign({}, removed, { ownership, pending: ownership === "removed", runtime: "stopped" })
    eq(Model.ownershipText(row), label)
    eq(Model.statusText(row), ownership === "removed" ? "removed, pending apply" : "stopped")
    eq(Model.hiddenReason(row, { upstreamOk: true, pkgScript: "/pkg" }, "edit"), reason)
  }
})

test("mergeRows: running, failed, pending, then by name", () => {
  const rows = Model.mergeRows(disposable().concat(permanent()))
  eq(Model.rowNames(rows), ["p1", "bob", "p2", "alice", "p3", "p4", "p7"])
})

test("rowsFor derives status and subtitle per row", () => {
  const rows = Model.rowsFor(disposable().concat(permanent()))
  const by = {}
  for (const r of rows) by[r.name] = r
  eq(by.bob.status, "running")
  eq(by.bob.subtitle, "disposable · python")
  eq(by.p1.status, "changed, pending apply")
  eq(by.p2.status, "failed")
  eq(by.p2.subtitle, "permanent · declared in your flake")
  eq(by.p4.status, "not built yet")
  eq(by.p4.subtitle, "permanent · apps.nix, edited by hand")
  eq([by.bob.up, by.p2.failing], [true, true])
})

test("filterRows matches name, template and kind, case-insensitively", () => {
  const rows = disposable().concat(permanent())
  eq(Model.rowNames(Model.filterRows(rows, "BOB")), ["bob"])
  eq(Model.rowNames(Model.filterRows(rows, "python")), ["bob", "p1"])
  ok(Model.filterRows(rows, "perm").every(r => r.kind === "permanent"))
  eq(Model.filterRows(rows, "  ").length, rows.length)
})

test("rowRecord keeps the literal owner label on disposable rows", () => {
  const owner = "<b>agent</b> & helper"
  const vms = Model.parseVmList(JSON.stringify([{ name: "owned", owner }]))
  const rows = Model.rowsFor(Model.disposableRows(vms).concat(disposable(), permanent()))
  const records = rows.map(Model.rowRecord)
  const owned = records.find(r => r.name === "owned")
  eq([owned.owner, owned.ownerText], [owner, "Agent · " + owner])
  ok(records.filter(r => r.name !== "owned").every(r => r.owner === "" && r.ownerText === ""))
})

test("filterRows accepts only the exact trimmed /agent token for ownership", () => {
  const vms = Model.parseVmList(JSON.stringify([
    { name: "owned", owner: "runner", running: true },
    { name: "stopped", owner: "runner" },
    { name: "agent-by-name" },
    { name: "invalid", owner: "\nrunner" }
  ]))
  const rows = Model.rowsFor(Model.disposableRows(vms).concat(disposable(), permanent()))
  const names = query => Model.rowNames(Model.filterRows(rows, query))
  eq(names("  /agent  "), ["owned", "stopped"])
  eq(names("/AGENT"), [])
  eq(names("/agent owned"), [])
  eq(names("agent"), ["agent-by-name"])
  eq(names("runner"), [])
  eq(names("BOB"), ["bob"])
})

test("rowRecord types every field", () => {
  const rec = Model.rowRecord({ key: "k", name: "n", up: "yes", memory: 4096 })
  eq(rec.up, false)
  eq(rec.pending, false)
  eq(rec.memory, "4096")
  eq(rec.subtitle, "")
  eq(Object.keys(rec).length, Model.ROW_FIELDS.length + 1)
})

test("rowByName finds a row of one kind only", () => {
  const rows = disposable().concat(permanent())
  eq(Model.rowByName(rows, "disposable", "bob").kind, "disposable")
  eq(Model.rowByName(rows, "permanent", "bob"), null)
})

test("clampCursor keeps the cursor inside the list", () => {
  eq(Model.clampCursor(5, 3), 2)
  eq(Model.clampCursor(-1, 3), 0)
  eq(Model.clampCursor(4, 0), 0)
})

test("resolveCursor follows the row when the list re-sorts (#21)", () => {
  const before = [{ key: "disposable:t2", name: "t2", kind: "disposable", runtime: "running" }, { key: "permanent:p1", name: "p1", kind: "permanent", runtime: "stopped" }, { key: "disposable:t1", name: "t1", kind: "disposable", runtime: "stopped" }, { key: "disposable:t3", name: "t3", kind: "disposable", runtime: "stopped" }]
  eq(before[2].key, "disposable:t1")
  const after = [{ key: "disposable:t1", name: "t1", kind: "disposable", runtime: "running" }, { key: "disposable:t2", name: "t2", kind: "disposable", runtime: "running" }, { key: "permanent:p1", name: "p1", kind: "permanent", runtime: "stopped" }, { key: "disposable:t3", name: "t3", kind: "disposable", runtime: "stopped" }]
  const c = Model.resolveCursor(after, "disposable:t1", 2)
  eq(c.key, "disposable:t1")
  eq(c.index, 0)
  ok(after[2].key === "permanent:p1", "p1 now holds the old index")
})

test("resolveCursor keeps the position when the row is gone (#21)", () => {
  const gone = [{ key: "disposable:t2", name: "t2", kind: "disposable", runtime: "running" }, { key: "disposable:t3", name: "t3", kind: "disposable", runtime: "stopped" }, { key: "permanent:p1", name: "p1", kind: "permanent", runtime: "stopped" }]
  const c = Model.resolveCursor(gone, "disposable:t1", 2)
  eq(c.index, 2)
  eq(c.key, gone[2].key)
  const last = Model.resolveCursor(gone, "disposable:zz", 9)
  eq(last.index, gone.length - 1)
  eq(last.key, gone[gone.length - 1].key)
})

test("resolveCursor on an empty list (#21)", () => {
  const e = Model.resolveCursor([], "disposable:t1", 3)
  eq(e.key, "")
  eq(e.index, 0)
  const n = Model.resolveCursor(null, "", 0)
  eq(n.key, "")
  eq(n.index, 0)
})

test("resolveCursor with no key falls back to the index (#21)", () => {
  const rows = [{ key: "disposable:t1", name: "t1", kind: "disposable", runtime: "running" }, { key: "disposable:t2", name: "t2", kind: "disposable", runtime: "running" }, { key: "disposable:t3", name: "t3", kind: "disposable", runtime: "stopped" }]
  eq(Model.resolveCursor(rows, "", 1).key, rows[1].key)
  eq(Model.resolveCursor(rows, "", 99).key, rows[rows.length - 1].key)
  eq(Model.resolveCursor(rows, "", 99).index, rows.length - 1)
})

test("resolveCursor takes the first row with the key (#21)", () => {
  const dup = [{ key: "disposable:t9", name: "t9", kind: "disposable", runtime: "stopped" }, { key: "disposable:t1", name: "t1", kind: "disposable", runtime: "stopped" }, { key: "disposable:t1", name: "t1", kind: "disposable", runtime: "running" }]
  eq(Model.resolveCursor(dup, "disposable:t1", 2).index, 1)
})

test("reconcilePlan turns one key order into another", () => {
  const apply = (keys, rows) => {
    const out = keys.slice()
    for (const op of Model.reconcilePlan(keys, rows)) {
      if (op.op === "remove") out.splice(op.index, 1)
      else if (op.op === "insert") out.splice(op.index, 0, op.row.key)
      else out.splice(op.to, 0, out.splice(op.from, 1)[0])
    }
    return out
  }
  const rows = (...keys) => keys.map(key => ({ key }))
  eq(apply(["a", "b", "c"], rows("c", "a", "d")), ["c", "a", "d"])
  eq(apply([], rows("a")), ["a"])
  eq(apply(["a"], []), [])
  eq(Model.reconcilePlan(["a", "b"], rows("a", "b")), [])
})

test("counts, summaryText and footerText", () => {
  const rows = disposable().concat(permanent())
  eq(Model.counts(rows), { total: 7, running: 2, failing: 1, pending: 1 })
  eq(Model.summaryText(rows, true), "2 of 7 running")
  eq(Model.summaryText([], true), "No VMs")
  eq(Model.summaryText(rows, false), "nixarchy-vm not found")
  eq(Model.footerText(rows), "7 VMs · 2 running · 1 pending")
  eq(Model.footerText(disposable().slice(1)), "1 VM · 1 running")
})

test("emptyText says why the list is empty", () => {
  const base = { everLoaded: true, reachable: true, filtered: false, showStopped: true }
  eq(Model.emptyText(Object.assign({}, base, { everLoaded: false })), "Loading…")
  eq(Model.emptyText(Object.assign({}, base, { reachable: false })), "nixarchy-vm is not on PATH")
  eq(Model.emptyText(Object.assign({}, base, { filtered: true })), "Nothing matches that filter")
  eq(Model.emptyText(Object.assign({}, base, { showStopped: false })), "No running VMs")
  eq(Model.emptyText(base), "No VMs yet — press c to create one")
})

test("every shortcut group renders, in the order first seen", () => {
  const groups = Model.shortcutGroups()
  eq(groups.map(g => g.title), ["Move", "VM", "All VMs", "Panel", "Question", "Form", "Secrets", "Log"])
  ok(groups.every(g => g.entries.length > 0))
})

test("stepCursor: the first ↓ lands on the first row (#5)", () => {
  const S = (active, index, delta, total) => Model.stepCursor(active, index, delta, total)
  eq(S(false, 0, 1, 0), { active: false, index: 0, toFilter: true })   // no rows
  eq(S(true, 1, -1, 0), { active: false, index: 0, toFilter: true })
  eq(S(false, 0, 1, 3), { active: true, index: 0, toFilter: false })   // inactive ↓: row 0
  eq(S(false, 2, 1, 3), { active: true, index: 0, toFilter: false })
  eq(S(false, 0, -1, 3), { active: false, index: 0, toFilter: true })  // inactive ↑: filter
  eq(S(false, 2, 0, 3), { active: true, index: 2, toFilter: false })   // filter's ↓ (delta 0), as today
  eq(S(false, 7, 0, 3), { active: true, index: 2, toFilter: false })
  eq(S(true, 0, -1, 3), { active: false, index: 0, toFilter: true })   // ↑ from row 0: filter
  eq(S(true, 0, 1, 3), { active: true, index: 1, toFilter: false })
  eq(S(true, 2, 1, 3), { active: true, index: 2, toFilter: false })    // clamped at the end
  eq(S(true, 2, -1, 3), { active: true, index: 1, toFilter: false })
  eq(S(true, 1, 0, 3), { active: true, index: 1, toFilter: false })
})

test("hiddenReason: a running disposable VM must stop before template edit", () => {
  const stopped = { kind: "disposable", name: "demo", runtime: "stopped" }
  const running = { kind: "disposable", name: "demo", runtime: "running" }
  eq(Model.hiddenReason(stopped, { upstreamOk: true }, "edit"), "")
  eq(Model.hiddenReason(running, { upstreamOk: true }, "edit"), "stop it first to change the template")
})

test("cardWidth holds a fraction of the host's offer between two bounds (#24)", () => {
  // Nothing offered yet (first frame): the floor, never 0.
  eq(Model.cardWidth(0, 0.3, 380, 620), 380)
  eq(Model.cardWidth(-1, 0.3, 380, 620), 380)
  // A fraction landing inside, under the floor, and over the ceiling.
  eq(Model.cardWidth(1600, 0.3, 380, 620), 480)
  eq(Model.cardWidth(800, 0.3, 380, 620), 380)
  eq(Model.cardWidth(4000, 0.3, 380, 620), 620)
  // Rounded, not truncated.
  eq(Model.cardWidth(1001, 0.5, 100, 900), 501)
  // A caller that passes the bounds the wrong way round still gets a sane span.
  eq(Model.cardWidth(1600, 0.3, 620, 380), 480)
  eq(Model.cardWidth(0, 0.3, 620, 380), 380)
})

test("menuGeometry sizes and places the menu on a normal screen (#50)", () => {
  eq(Model.menuGeometry(2560, 1440, 560, 1500, 700, 32, 24, 16),
    { width: 1440, height: 724, top: 239 })
})

test("menuGeometry caps both dimensions on a small screen (#50)", () => {
  eq(Model.menuGeometry(800, 500, 560, 1100, 700, 200, 24, 16),
    { width: 720, height: 425, top: 25 })
})

test("menuGeometry keeps a nonzero natural size before the screen is known (#50)", () => {
  eq(Model.menuGeometry(0, 0, 560, 1100, 700, 32, 24, 16),
    { width: 592, height: 724, top: 16 })
})

test("menuGeometry: the gap floor, one unknown axis, fractions and a swapped floor (#50 review)", () => {
  // A card taller than the screen allows still keeps the gap above it.
  eq(Model.menuGeometry(2560, 100, 560, 1100, 900, 32, 24, 16).top, 16)
  // One axis unknown is no screen.
  eq(Model.menuGeometry(2560, 0, 560, 1100, 700, 32, 24, 16), { width: 592, height: 724, top: 16 })
  eq(Model.menuGeometry(0, 1440, 560, 1100, 700, 32, 24, 16), { width: 592, height: 724, top: 16 })
  // Style.space() returns fractions; the result is whole pixels.
  const g = Model.menuGeometry(1920, 1080, 560.4, 1100.6, 300.3, 10.5, 10.5, 12.3)
  ok(Number.isInteger(g.width) && Number.isInteger(g.height) && Number.isInteger(g.top))
  // The real 1100 ceiling, and a floor above the ceiling.
  eq(Model.menuGeometry(2560, 1440, 560, 1100, 700, 32, 24, 16).width, 1132)
  eq(Model.menuGeometry(2560, 1440, 1100, 560, 700, 32, 24, 16).width, 1132)
})

test("bodyBudget is what the chrome leaves (#24)", () => {
  eq(Model.bodyBudget(1000, 200), 800)
  eq(Model.bodyBudget(0, 200), 0)
  eq(Model.bodyBudget(-5, 200), 0)
  // A card too short for its own chrome clamps to 0 rather than going negative.
  eq(Model.bodyBudget(150, 200), 0)
  eq(Model.bodyBudget(200, 200), 0)
  eq(Model.bodyBudget(201, 200), 1)
})

test("listActions hides assist when the schema could not be read (#23)", () => {
  const base = { upstreamOk: true, agent: "claude", aiAssist: true }
  ok(Model.listActions(Object.assign({ schemaLoaded: true }, base), {}).assist)
  // schema.json unreadable: the reply could never be validated, so offering i
  // would be offering a dead key.
  ok(!Model.listActions(Object.assign({ schemaLoaded: false }, base), {}).assist)
  // Absent (an older state object) must not hide it.
  ok(Model.listActions(base, {}).assist)
  ok(!Model.listActions({ upstreamOk: true, agent: "", aiAssist: true, schemaLoaded: true }, {}).assist)
})

test("a name the writers cannot emit is listed, not editable (#38)", () => {
  const P = "programs.nixarchy.services.microvm.machines."
  const body = '{ template = "shell"; autostart = false; memory = 1024; cores = 1; ' +
    'sshPort = null; shares = [ ]; }'
  const line = (n) => "  " + P + n + " = " + body + ";  #@opt " + P + n
  const at = (n) => Model.parseMachineLines(line(n)).filter(m => m.name === n)[0]

  // A valid name with a valid body is ours to edit, as before.
  eq(at("p1").ownership, "managed")

  // A leading digit is not a name any writer will emit, so the row must not
  // offer an edit or a remove it cannot carry out.
  eq(at("9x").ownership, "managed-unsupported")
  ok(at("9x").fields, "its fields are still parsed, so the row shows the template")
  eq(at("9x").fields.template, "shell")

  // a_b is valid Nix and stays fully managed.
  eq(at("a_b").ownership, "managed")
})

test("capLog merges, caps each line and keeps the last 400 (#39)", () => {
  // The whole growth rule, in the one place that owns it.
  eq(Model.capLog([], ["a"]), ["a"])
  eq(Model.capLog(["x"], ["a", "b"]), ["x", "a", "b"])
  eq(Model.capLog(["a"], []), ["a"])
  eq(Model.capLog(null, null), [])

  // Crossing the cap keeps exactly 400 and drops from the front.
  const existing = Array.from({ length: 399 }, (_, i) => "e" + i)
  const capped = Model.capLog(existing, ["n1", "n2", "n3"])
  eq(capped.length, 400)
  eq(capped[0], "e2")
  eq(capped[399], "n3")

  // Incoming lines are cleaned; existing ones are already clean and are not
  // re-processed.
  ok(Model.capLog([], ["\u001b[31mred\u001b[0m"])[0] === "red")
  eq(Model.capLog([], ["x".repeat(3000)])[0].length, 2048)
})

test("sharesText and secretsText are one-line summaries (#59)", () => {
  eq(Model.sharesText({ shares: "/home/u/src:/work /data:/d:rw" }, "/home/u"), "⇄ ~/src→/work, /data→/d rw")
  eq(Model.sharesText({ shares: "/home/ux/a:/a:ro" }, "/home/u"), "⇄ /home/ux/a→/a")
  eq(Model.sharesText({ shares: "" }, "/home/u"), "")
  eq(Model.secretsText({ secrets: ["GH_TOKEN", "NPM"] }), "🔑 GH_TOKEN, NPM")
  eq(Model.secretsText({ secrets: [] }), "")
  eq(Model.secretsText({}), "")
  eq(Model.rwShares({ shares: "/a:/a /b:/b:rw" }), ["/b:/b:rw"])
})

test("a names-only secrets change changes the row record (#59)", () => {
  const base = { key: "disposable:t1", name: "t1", kind: "disposable", runtime: "stopped", shares: "", secrets: [] }
  const a = Model.rowRecord(Model.rowsFor([base], "/h")[0])
  const b = Model.rowRecord(Model.rowsFor([Object.assign({}, base, { secrets: ["GH_TOKEN"] })], "/h")[0])
  ok(Model.ROW_FIELDS.some(f => a[f] !== b[f]))
  eq(b.secretsText, "🔑 GH_TOKEN")
})
