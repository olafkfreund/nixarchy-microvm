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
