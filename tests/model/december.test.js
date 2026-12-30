const { test, eq, ok, Model } = require("../harness.js")

// The bugs from the December review (#72). Each case failed before its fix.

const HOME = "/home/u", STATE = "/home/u/.local/state/nixarchy/microvm"
const TPL = [{ name: "shell", label: "Shell", note: "" }]
const PKG = "/x/nixarchy-pkg"
const GOOD = { upstreamOk: true, pkgScript: PKG, shares: true, servicesRow: true, pendingUnsure: false }
const P1 = "programs.nixarchy.services.microvm.machines.p1"
const value = memory => '{ template = "shell"; autostart = true; memory = ' + memory + '; cores = 1; sshPort = 2222; shares = [ ]; modules = [ { users.users.dev.openssh.authorizedKeys.keys = [ "ssh-ed25519 AAAA" ]; } ]; }'
const line = (memory, indent) => (indent || "  ") + P1 + " = " + value(memory) + "; #@opt " + P1
const NOTHING = { ok: true, neverApplied: false, machines: {}, service: false }
const rowsOf = (text, pending) => Model.rowsFor(Model.permanentRows([{ name: "p1", active: "active" }], Model.parseMachineLines(text), pending || NOTHING), HOME)

// The run usage line as nixarchy printed it at each commit.
const RUN_8C0895F1 = "  nixarchy vm run [--detach] [--ssh-agent] [--gpg-agent] [--no-ssh-agent] [--no-gpg-agent] [--clone-max-gib N] <name>\n"
const RUN_66F92E15 = "  nixarchy vm run [--detach] [--ssh-agent] [--gpg-agent] [--no-ssh-agent] [--no-gpg-agent] <name>\n"

test("B1: a start names every signing agent the user did not pick, on every nixarchy that can default them on", () => {
  for (const help of [RUN_8C0895F1, RUN_66F92E15]) {
    const f = Model.upstreamFeatures(help)
    eq(f.forwarding, ["ssh", "gpg"])
    eq(f.noForwarding, ["ssh", "gpg"])
    eq(Model.runDetachArgv("c", f.noForwarding), ["nixarchy-vm", "run", "--detach", "--no-ssh-agent", "--no-gpg-agent", "c"])
    eq(Model.runForwardingArgv("c", ["ssh"], f.forwarding, f.noForwarding), ["nixarchy-vm", "run", "--detach", "--ssh-agent", "--no-gpg-agent", "c"])
    eq(Model.runForwardingArgv("c", ["ssh", "gpg"], f.forwarding, f.noForwarding), ["nixarchy-vm", "run", "--detach", "--ssh-agent", "--gpg-agent", "c"])
  }
  // A layout the usage pattern does not know still yields the off flags.
  eq(Model.upstreamFeatures("run {--ssh-agent|--no-ssh-agent} {--gpg-agent|--no-gpg-agent}").noForwarding, ["ssh", "gpg"])
  // Older nixarchy forwards nothing by default and refuses the flags.
  eq(Model.upstreamFeatures("  nixarchy vm run --detach [--ssh-agent] [--gpg-agent] <name>\n").noForwarding, undefined)
  eq(Model.runDetachArgv("c", undefined), ["nixarchy-vm", "run", "--detach", "c"])
})

test("B2: a read-only share says so, reads back, and is refused where nothing protects it", () => {
  const f = Object.assign(Model.emptyForm("permanent"), { name: "p1", shares: "/srv/a:/mnt/a /srv/b:/mnt/b:rw" })
  const sn = Model.machineSnippet(f, [], TPL, HOME, STATE, GOOD)
  ok(/tag = "a"; readOnly = true; \}/.test(sn), sn)
  ok(/tag = "b"; readOnly = false; \}/.test(sn), sn)
  eq(Model.parseMachineSnippet(sn).shares, "/srv/a:/mnt/a /srv/b:/mnt/b:rw")
  // A line from before this change still reads.
  eq(Model.parseMachineSnippet(sn.replace(" readOnly = true;", "")).shares, "/srv/a:/mnt/a /srv/b:/mnt/b:rw")
  const old = Object.assign({}, GOOD, { shares: false })
  const ro = Object.assign({}, f, { shares: "/srv/a:/mnt/a" })
  ok(/update nixarchy/.test(Model.validateForm(ro, [], TPL, HOME, STATE, old).errors.shares))
  eq(Model.machineSnippet(ro, [], TPL, HOME, STATE, old), null)
  eq(Model.validateForm(Object.assign({}, f, { shares: "" }), [], TPL, HOME, STATE, old).errors.shares, undefined)
})

test("B3: an edit is refused once its line is not the one the form was opened on", () => {
  const opened = Object.assign(Model.formFromRow(rowsOf(line(1024))[0]), { cores: "2" })
  eq(Model.editConflict(opened, rowsOf(line(1024))), "")
  eq(Model.submitArgvs(opened, rowsOf(line(1024)), TPL, HOME, STATE, GOOD).length, 1)
  const cases = {
    changed: rowsOf(line(4096)),
    whitespace: rowsOf(line(1024, "      ")),
    unsupported: rowsOf("  " + P1 + " = lib.mkForce { }; #@opt " + P1),
    removed: rowsOf(""),
    gone: []
  }
  for (const name in cases) {
    ok(/^p1 changed since you opened this form/.test(Model.editConflict(opened, cases[name])), name)
    eq(Model.submitArgvs(opened, cases[name], TPL, HOME, STATE, GOOD), null, name)
  }
  // Creating, and a disposable VM's template, have no line to compare.
  eq(Model.editConflict(Object.assign(Model.emptyForm("permanent"), { name: "p2" }), []), "")
  eq(Model.editConflict(Model.formFromRow({ kind: "disposable", name: "a", template: "shell" }), []), "")
})

test("B4: the SSH console needs a pending read that is current and good", () => {
  const unsure = o => Model.pendingUnsure(Object.assign({ pkgScript: PKG, pending: NOTHING, stale: false, sync: false }, o))
  eq(unsure({}), false)
  eq(unsure({ pending: Model.parsePending("") }), true)                 // before the first reply
  eq(unsure({ stale: true }), true)
  eq(unsure({ sync: true }), true)
  eq(unsure({ pkgScript: "" }), true)                                   // never there, or gone
  eq(unsure({ pending: Model.parsePending('{"ok":true,"writing":true,"changes":[]}') }), true)
  eq(unsure({ pending: Model.parsePending('{"ok":true,"writing":false,"changes":[]}') }), false)
  const row = rowsOf(line(1024))[0]
  eq(Model.verbForKey(row, GOOD, "enter"), "console")
  const waiting = Object.assign({}, GOOD, { pendingUnsure: true })
  eq(Model.verbForKey(row, waiting, "enter"), null)
  eq(Model.consoleTarget(row, waiting, [], HOME), null)
  ok(/pending changes/.test(Model.hiddenReason(row, waiting, "console")))
  ok(/nixarchy\.pkg/.test(Model.hiddenReason(row, Object.assign({}, waiting, { pkgScript: "" }), "console")))
})

test("B5: the help sheet holds the keyboard in every mode, below only a question", () => {
  for (const mode of ["list", "form", "review", "log", "secrets", "forwarding"]) {
    eq(Model.focusTarget({ mode, helpOpen: true }), "help")
    eq(Model.focusTarget({ mode, helpOpen: true, confirmOpen: true }), "confirm")
  }
})

const CATALOG = Model.parseTemplates(JSON.stringify([
  { name: "shell", label: "Shell", note: "A bare shell." },
  { name: "lab", label: "lab", note: "Host profile" },
  { name: "CI_box", label: "CI_box", note: "Host profile" },
  { name: "Bad_Builtin", label: "x", note: "Not a profile" },
  { name: "9x", label: "9x", note: "Host profile" }
]))
const check = (f, kind) => Model.validateForm(Object.assign(Model.emptyForm(kind || "permanent"), { name: "p9" }, f), [], CATALOG, HOME, STATE, GOOD)

test("B6: share tags and guest paths are ones nixarchy's module accepts", () => {
  const tags = list => Model.shareTags(list.map(p => ({ source: "/h", mountPoint: p })))
  eq(tags(["/mnt/build.out", "/mnt/work0", "/mnt/work3", "/mnt/work4"]), ["build-out", "work0-2", "work3-2", "work4"])
  for (const t of tags(["/mnt/a.b.c", "/", "/mnt/" + "x".repeat(80)])) ok(/^[A-Za-z0-9_-]{1,64}$/.test(t), t)
  for (const kind of ["permanent", "disposable"]) ok(/cannot contain \+/.test(check({ shares: "/srv:/mnt/c++" }, kind).errors.shares), kind)
  // The host side may hold one, and a line an earlier version wrote still reads.
  eq(check({ shares: "/srv/c++:/mnt/cpp" }).errors, {})
  for (const tag of ["work0", "build.out"])
    eq(Model.parseMachineSnippet('{ template = "shell"; autostart = true; memory = 1024; cores = 1; sshPort = null; shares = [ { source = "/srv"; mountPoint = "/mnt/c++"; tag = "' + tag + '"; } ]; }').shares, "/srv:/mnt/c++")
})

test("B7: host profiles are for disposable VMs only, under their own name rule", () => {
  eq(CATALOG.map(t => [t.name, t.profile]), [["shell", false], ["lab", true], ["CI_box", true]])
  eq(check({ template: "CI_box" }, "disposable").errors, {})
  eq(Model.createVmArgv("a", "CI_box", CATALOG, "", HOME, STATE), ["nixarchy-vm", "create", "a", "--template", "CI_box"])
  eq(Model.setTemplateArgv("a", "CI_box", CATALOG), ["nixarchy-vm", "set-template", "a", "CI_box"])
  for (const template of ["lab", "CI_box"]) ok(check({ template }).errors.template, template)
  eq(Model.templatesMatching(CATALOG, "", "permanent").map(t => t.name), ["shell"])
  eq(Model.templatesMatching(CATALOG, "", "disposable").length, 3)
  eq(Model.parseVmList('[{"name":"a","template":"CI_box","running":false}]')[0].template, "CI_box")
  eq(Model.parseVmList('[{"name":"a","template":"$(id)","running":false}]')[0].template, "?")
})

test("B8: a Nix reserved word is not a permanent name", () => {
  for (const name of ["if", "then", "else", "assert", "with", "let", "in", "inherit", "rec"]) {
    ok(/reserved/.test(check({ name }).errors.name), name)
    eq(Model.isNixAttrName(name), false)
    eq(check({ name }, "disposable").errors.name, undefined)
  }
  for (const name of ["iff", "or", "true", "input"]) eq(check({ name }).errors.name, undefined, name)
})

test("B9: exactly 2048 MiB warns and is allowed", () => {
  ok(/2048/.test(check({ memory: "2048" }).warnings.memory))
  eq(check({ memory: "2048" }).ok, true)
  for (const memory of ["2047", "2049"]) eq(check({ memory }).warnings.memory, undefined)
})

test("a FIDO ECDSA key is a key", () => {
  const key = "sk-ecdsa-sha2-nistp256@openssh.com AAAAInNr"
  eq(Model.normalizeSshKey(key + " me@here"), key)
})

test("B10: something queued is what keeps the bar reading", () => {
  const pending = changes => Model.parsePending(JSON.stringify({ ok: true, neverApplied: false, writing: false, changes }))
  eq(Model.pendingDue(Model.emptyPending(), false), false)
  eq(Model.pendingDue(pending([]), false), false)
  eq(Model.pendingDue(pending([{ marker: "opt:" + P1, change: "added" }]), false), true)
  eq(Model.pendingDue(pending([{ marker: ":microvm", change: "added" }]), false), true)
  eq(Model.pendingDue(pending([]), true), true)                          // a read is still owed
})

test("B15: the footer line shows a failure, then the row's hint, then the finish", () => {
  const f = o => Model.footerLine(Object.assign({ upstreamOk: true, streamExit: -1, streamTitle: "run a", hint: "" }, o))
  eq(f({ upstreamOk: false, upstreamError: "" }), "checking nixarchy…")
  eq(f({ presets: [{ label: "x" }], presetArmed: true }), "1 x")
  eq(f({ streaming: true, hint: "h" }), "run a …   o to watch")
  eq(f({ streamExit: 1, hint: "h" }), "run a failed   o shows the log")
  eq(f({ streamExit: 0, hint: "h" }), "h")
  eq(f({ streamExit: 0, hint: "h", rowPending: true, apply: true }), "h   a applies")
  eq(f({ streamExit: 0 }), "run a finished   o shows the log")
  ok(/^queued for the next rebuild/.test(f({ apply: true, hint: "h" })))
  eq(f({}), "")
})

test("B16: names from object internals are not pending, and every listed VM is shown", () => {
  for (const pending of [Model.emptyPending(), Model.parsePending(""), NOTHING]) {
    const row = Model.permanentRows([{ name: "constructor", active: "active" }], [], pending)[0]
    eq([row.pending, row.ownership], [false, "flake"])
  }
  const long = "a".repeat(200)
  const names = ["--help", "_x", "9x", long]
  const vms = Model.parseVmList(JSON.stringify(names.concat(["", "a/b", "a b", "b".repeat(256)]).map(name => ({ name, template: "shell", running: false }))))
  eq(vms.map(v => v.name), names)
  const rows = Model.disposableRows(vms)
  for (const name of names.slice(0, 3)) {
    const row = Model.rowByName(rows, "disposable", name)
    eq(Model.actionsFor(row, GOOD).map(a => a.verb), ["copy"], name)
    eq(Model.hiddenReason(row, GOOD, "console"), "nixarchy no longer accepts this name; remove it with nixarchy vm rm -- " + name)
  }
  ok(Model.verbForKey(Model.rowByName(rows, "disposable", long), GOOD, "x") === "remove")
  eq(Model.rmVmArgv(long), ["nixarchy-vm", "rm", long])
  eq(Model.rmVmArgv("--help"), null)
  eq(Model.copyArgv("--help"), ["wl-copy", "--trim-newline", "--", "--help"])
  eq(Model.copyArgv("a b"), null)
})

test("U1: an applied machine whose unit is not loaded is stopped, not unbuilt", () => {
  const runtime = (pending, unsure) => Model.permanentRows([], Model.parseMachineLines(line(1024)), pending, unsure)[0].runtime
  const change = c => ({ ok: true, neverApplied: false, machines: { p1: c }, service: false })
  eq(runtime(NOTHING, false), "stopped")
  eq(runtime(change("changed"), false), "stopped")
  eq(runtime(change("added"), false), "none")
  eq(runtime(Object.assign({}, NOTHING, { neverApplied: true }), false), "none")
  eq(runtime(NOTHING, true), "none")
  eq(runtime(NOTHING), "none")
  eq(Model.permanentRows([{ name: "p1", active: "active" }], Model.parseMachineLines(line(1024)), NOTHING, false)[0].runtime, "running")
})

test("presets are read by name first, and only plain names are read", () => {
  eq(Model.parsePresetNames("\x1eb.json\x1ea.json"), ["a.json", "b.json"])
  eq(Model.parsePresetNames(""), [])
  eq(Model.presetsArgv("/home/u/.config", []), null)
  eq(Model.presetsArgv("/home/u/.config", ["../x.json", "a/b.json", "x\n.json", ".h.json", "x.txt"]), null)
  const many = Array.from({ length: 40 }, (_, i) => "p" + String(i + 10) + ".json")
  const argv = Model.presetsArgv("/home/u/.config", many.slice().reverse())
  eq(argv.filter(a => /\.json$/.test(a)).map(a => a.split("/").pop()), many.slice(0, 32))
  ok(argv.filter(a => /\.json$/.test(a)).every(a => a[0] === "/"))
  eq(Model.parsePresets("\x1ea.json\x1f{}", 40).more, 8)
})

test("B13: a queued command runs only for the operation that queued it", () => {
  eq(Model.continuationDue(4, 4, 1), true)
  eq(Model.continuationDue(4, 5, 0), false)   // abandoned: the queue is empty
  eq(Model.continuationDue(4, 6, 1), false)   // abandoned, then a new two-step operation
  eq(Model.continuationDue(4, 4, 0), false)
})

test("Codex diff review: names, profiles and the old-style hint", () => {
  const at = "programs.nixarchy.services.microvm.machines._box"
  const text = "  " + at + ' = { template = "shell"; autostart = true; memory = 1024; cores = 1; sshPort = null; shares = [ ]; }; #@opt ' + at
  const pending = Model.parsePending(JSON.stringify({ ok: true, changes: [{ marker: "opt:" + at, change: "added" }] }))
  const queued = Model.permanentRows([], Model.parseMachineLines(text), pending, false)[0]
  eq([queued.name, queued.pending, queued.runtime], ["_box", true, "none"])
  // Applied, but no unit command can be built for the name: offer none.
  const applied = Model.permanentRows([], Model.parseMachineLines(text), NOTHING, false)[0]
  eq(Model.unitArgv("start", "_box"), null)
  eq(Model.actionsFor(applied, GOOD).map(a => a.verb).filter(v => /^(start|stop|restart|logs)$/.test(v)), [])

  const long = "a".repeat(65)
  const host = Model.parseTemplates(JSON.stringify([{ name: long, note: "Host profile" }]))
  eq(host.map(t => t.name), [long])
  ok(Model.isTemplate(long, host, "disposable"))
  eq(Model.parseVmList(JSON.stringify([{ name: "t1", template: long, running: false }]))[0].template, long)

  const old = running => Model.disposableRows(Model.parseVmList(JSON.stringify([{ name: "_x", template: "shell", running }])))[0]
  ok(/nixarchy vm stop -- _x$/.test(Model.hiddenReason(old(true), GOOD, "console")))
  ok(/nixarchy vm rm -- _x$/.test(Model.hiddenReason(old(false), GOOD, "console")))
})
