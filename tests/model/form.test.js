const { test, eq, ok, Model, TEMPLATES, SNIPPET, LIST_JSON, UNITS_JSON, APPS_NIX, PENDING_JSON } = require("../harness.js")

const HOME = "/home/user"
const STATE_DIR = HOME + "/.local/state/nixarchy/microvm"
const rows = Model.disposableRows(Model.parseVmList(LIST_JSON))
  .concat(Model.permanentRows(Model.parseUnits(UNITS_JSON), Model.parseMachineLines(APPS_NIX), Model.parsePending(PENDING_JSON)))
const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGtestkey"
const form = (over, kind) => Object.assign(Model.emptyForm(kind || "permanent"), { name: "t1" }, over || {})
const errors = (over, kind) => Model.validateForm(form(over, kind), rows, TEMPLATES, HOME, STATE_DIR).errors
const snippet = (over) => Model.machineSnippet(form(over), rows, TEMPLATES, HOME, STATE_DIR)

// Everything that means something to a shell or to Nix's string syntax.
const HOSTILE = ["$(id)", "`id`", "a;b", "a|b", "a&b", "a>b", "a<b", "a'b", 'a"b', "a\\b", "a\nb", "${HOME}", "a b"]

test("nixSafe is the set nixString may be handed (#22)", () => {
  ok(!Model.nixSafe('a"b'), "a quote ends the Nix string")
  ok(!Model.nixSafe("a\\b"), "a backslash escapes in Nix")
  ok(!Model.nixSafe("a${b}"), "${ interpolates at eval time")
  ok(!Model.nixSafe("a\u0001b"), "control characters")
  ok(Model.nixSafe("/home/user/c++"), "a plain path is fine")
  ok(Model.nixSafe(""), "empty is writable")
})

test("isHostHome and isHostPath reject what the emitter cannot write (#22)", () => {
  ok(Model.isHostHome("/home/user"))
  ok(!Model.isHostHome(""), "empty HOME cannot expand ~/")
  ok(!Model.isHostHome("~/x"), "HOME is absolute, never ~/-relative")
  ok(!Model.isHostHome("/home/a\"b"), "a quote would break the emitted string")
  ok(!Model.isHostHome("/home/${x}"), "interpolation")
  ok(!Model.isHostHome("/home/../root"), "no .. segment")
  ok(Model.isHostPath("~/src"), "the host side may be ~/-relative")
  ok(Model.isHostPath("/srv/a.b"), "a dot inside a name is not a segment")
  ok(!Model.isHostPath("~/../etc"), "no .. segment")
  ok(!Model.isHostPath("/srv/./etc"), "no . segment")
})

test("a pathological HOME blocks ~/ shares, not absolute ones (#22)", () => {
  const BAD = ["/home/${builtins.currentTime}", 'a"b'.replace("a", "/home/"), "/home/a\\b", "", "/home/a b", "~/x", "/home/../root"]
  for (const bad of BAD) {
    const f = form({ shares: "~/src:/mnt/src" })
    ok(Model.validateForm(f, rows, TEMPLATES, bad, STATE_DIR).errors.shares, "shares error for HOME " + JSON.stringify(bad))
    eq(Model.machineSnippet(f, rows, TEMPLATES, bad, STATE_DIR), null)
    eq(Model.expandHome("~/src", bad), null)
    // An absolute share never needs HOME, so it is unaffected.
    const abs = form({ shares: "/srv:/mnt/srv" })
    eq(Model.validateForm(abs, rows, TEMPLATES, bad, STATE_DIR).errors, {})
    ok(Model.machineSnippet(abs, rows, TEMPLATES, bad, STATE_DIR), "absolute share still writes under a bad HOME")
    eq(Model.expandHome("/srv", bad), "/srv")
  }
})

test("the host side of a share rejects . and .. segments (#22)", () => {
  ok(errors({ shares: "~/../etc:/mnt/etc" }).shares)
  ok(errors({ shares: "/srv/../etc:/mnt/etc" }).shares)
  ok(errors({ shares: "/srv/./etc:/mnt/etc" }).shares)
  eq(errors({ shares: "/srv/a.b:/mnt/a" }), {})
})

test("share tags are sanitised into the parser's own class (#22)", () => {
  const tags = (sn) => [...sn.matchAll(/tag = "([^"]*)"/g)].map(m => m[1])

  const plus = snippet({ shares: "~/c++:/mnt/c++" })
  eq(tags(plus), ["c--"])
  ok(plus.indexOf('source = "/home/user/c++"') !== -1, "the source keeps its + characters")
  eq(Model.parseMachineSnippet(plus).shares, "/home/user/c++:/mnt/c++")

  // 58 leaves room for a "-NN" suffix inside the parser's 64.
  const long = snippet({ shares: "/a:/mnt/" + "x".repeat(65) })
  eq(tags(long)[0].length, 58)
  ok(Model.parseMachineSnippet(long), "and it still reads back")

  const clash = snippet({ shares: "/a:/mnt/c++ /b:/mnt/c--" })
  eq(tags(clash), ["c--", "c---2"])
  ok(tags(clash).every(t => t.length <= 64))
  ok(Model.parseMachineSnippet(clash))

  // A sanitised tag must still dodge the names guest.nix already mounts.
  eq(tags(snippet({ shares: "/a:/mnt/ro-store" })), ["ro-store-2"])
})

test("emptyForm: strings and bools only, disposable by default", () => {
  const f = Model.emptyForm()
  eq(f.kind, "disposable")
  eq(Model.emptyForm("permanent").kind, "permanent")
  eq(Model.emptyForm("anything").kind, "disposable")
  ok(Object.keys(f).every(k => typeof f[k] === "boolean" || typeof f[k] === "string"))
  eq(errors({}, "disposable"), {})
  eq(errors({}), {})
})

test("name rules differ per kind, and a name in use is refused only on create", () => {
  ok(errors({ name: "" }).name)
  for (const bad of HOSTILE.concat(["1abc", "Abc", "a_b", "-x", "x".repeat(33)])) ok(errors({ name: bad }).name, JSON.stringify(bad))
  eq(errors({ name: "dev-box-2" }), {})
  for (const bad of HOSTILE.concat(["1abc", "-x"])) ok(errors({ name: bad }, "disposable").name, JSON.stringify(bad))
  eq(errors({ name: "x".repeat(40) }, "disposable"), {})
  ok(errors({ name: "x".repeat(41) }, "disposable").name.endsWith("at most 40"))
  eq(errors({ name: "x".repeat(41), editing: true }, "disposable"), {})
  eq(errors({ name: "Dev_box" }, "disposable"), {})
  ok(errors({ name: "bob" }, "disposable").name)      // exists as a disposable VM
  eq(errors({ name: "bob" }), {})                       // but not as a permanent one
  ok(errors({ name: "p1" }).name)
  eq(Model.validateForm(Object.assign(form({ name: "p1" }), { editing: true }), rows, TEMPLATES, HOME, STATE_DIR).errors, {})
  eq(errors({ name: "Old_VM", editing: true }), {})
  eq(errors({ name: "1box", editing: true }, "disposable"), {})
  ok(errors({ name: "Old_VM" }).name)
  ok(errors({ name: "1box" }, "disposable").name)
})

test("template must come from the parsed list", () => {
  for (const bad of ["", "nope", "$(id)", "Shell"]) ok(errors({ template: bad }).template, bad)
  eq(errors({ template: "python" }), {})
  eq(Model.templatesMatching(TEMPLATES, "py").map(t => t.name), ["python"])
  eq(Model.templatesMatching(TEMPLATES, "").length, 2)
})

test("memory, cores and port are bounded integers; the port may be empty", () => {
  for (const bad of ["", "0", "255", "131073", "4G", "1e3", "-1", "4096.0", "$(id)"]) ok(errors({ memory: bad }).memory, bad)
  ok(!errors({ memory: "9000" }).memory)
  ok(Model.validateForm(form({ memory: "9000" }), rows, TEMPLATES, HOME, STATE_DIR).warnings.memory)
  for (const bad of ["", "0", "65", "two"]) ok(errors({ cores: bad }).cores, bad)
  for (const bad of ["22", "80", "65536", "abc", "22 22"]) ok(errors({ sshPort: bad }).sshPort, bad)
  eq(errors({ sshPort: "" }), {})
  eq(errors({ sshPort: "2223", sshKey: KEY }), {})
  ok(Model.validateForm(form({ sshPort: "2222" }), rows, TEMPLATES, HOME, STATE_DIR).warnings.sshKey)
})

test("a permanent SSH port cannot duplicate another machine's numeric port", () => {
  eq(errors({ sshPort: "02222" }).sshPort, "Port 2222 is already used by p1")
  eq(errors({ name: "p1", editing: true, sshPort: "2222" }), {})
  eq(errors({ sshPort: "2223" }), {})
  eq(errors({ sshPort: "2222" }, "disposable"), {})
})

test("the SSH key keeps its type and blob, drops the comment, refuses the rest", () => {
  eq(Model.normalizeSshKey(KEY + " user@host\n"), KEY)
  eq(Model.normalizeSshKey("  " + KEY), KEY)
  eq(Model.normalizeSshKey("ecdsa-sha2-nistp256 AAAA== c"), "ecdsa-sha2-nistp256 AAAA==")
  for (const bad of HOSTILE.concat(["ssh-dss AAAA", "ssh-ed25519", "ssh-ed25519 AAA$A", 'ssh-ed25519 AAAA"; x = "y', "ssh-ed25519 AAAA====", "AAAA"])) {
    eq(Model.normalizeSshKey(bad), "", JSON.stringify(bad))
    ok(errors({ sshKey: bad }).sshKey, JSON.stringify(bad))
  }
  eq(errors({ sshKey: "" }), {})
})

test("shares: host:guest pairs, guest normalised, reserved paths refused", () => {
  for (const bad of HOSTILE.filter(s => s !== "a b" && s !== "a\nb")) {
    ok(errors({ shares: "/a:/" + bad }).shares, "guest " + JSON.stringify(bad))
    ok(errors({ shares: "/" + bad + ":/x" }).shares, "host " + JSON.stringify(bad))
  }
  for (const bad of ["/a", "/a:/b:/c", "relative:/x", "/a:relative", "/a:/x/../etc", "/a:/x/./y", "/a:/", "/a:/nix", "/a:/nix/store", "/a:/mnt/host", "/a:/mnt/host/"]) {
    ok(errors({ shares: bad }).shares, bad)
  }
  eq(errors({ shares: "~/src:/mnt/src  /srv:/mnt//srv/" }), {})
  eq(Model.parseShares("~/src:/mnt/src /srv:/mnt//srv/", HOME, "permanent", STATE_DIR).shares, [
    { source: "/home/user/src", mountPoint: "/mnt/src", readOnly: true },
    { source: "/srv", mountPoint: "/mnt/srv", readOnly: true }
  ])
  eq(Model.normalizeGuestPath("/mnt//a/b/"), "/mnt/a/b")
  eq(Model.normalizeGuestPath("/"), "/")
  eq(Model.normalizeGuestPath("/a/../b"), null)
  eq(errors({ shares: "~:/mnt/home" }).shares, "share source is your home directory")
  eq(errors({ shares: HOME + ":/mnt/home" }).shares, "share source is your home directory")
})

test("shares cannot repeat a normalized guest path within one machine", () => {
  eq(Model.parseShares("/a:/mnt/a /b:/mnt//a/", HOME, "permanent", STATE_DIR), { error: "Two shares mount at /mnt/a" })
  eq(errors({ shares: "/a:/mnt/a /b:/mnt//a/" }).shares, "Two shares mount at /mnt/a")
  eq(errors({ shares: "/a:/mnt/src" }), {}) // p1 uses this path in a different VM
})

test("permanent shares, read-only ones too, require upstream support when features are given", () => {
  const check = (shares, features) => Model.validateForm(form({ shares }), rows, TEMPLATES, HOME, STATE_DIR, features).errors
  const unsupported = { shares: "this nixarchy cannot protect shares; update nixarchy" }
  eq(check("/a:/mnt/a:rw", { shares: false }), unsupported)
  eq(check("/a:/mnt/a:rw", {}), unsupported)
  eq(check("/a:/mnt/a:rw", { shares: true }), {})
  eq(check("/a:/mnt/a:ro", { shares: false }), unsupported)
  eq(check("/a:/mnt/a:ro", { shares: true }), {})
  eq(check("", { shares: false }), {})
})

test("share tags are the guest basename, unique, and never a built-in", () => {
  const tags = (list) => Model.shareTags(list.map(p => ({ source: "/h", mountPoint: p })))
  eq(tags(["/mnt/src", "/data/src", "/x/hostdir", "/y/ro-store", "/src"]), ["src", "src-2", "hostdir-2", "ro-store-2", "src-3"])
  eq(tags([]), [])
})

test("machineSnippet writes every field, defaults included, from validated values only", () => {
  eq(snippet({ template: "python", memory: "4096", cores: "2", sshPort: "2223", shares: "~/src:/mnt/src", sshKey: KEY + " me@here" }), SNIPPET.replace("sshPort = 2222", "sshPort = 2223").replace('tag = "src";', 'tag = "src"; readOnly = true;'))
  eq(snippet({}), '{ template = "shell"; autostart = true; memory = 1024; cores = 1; sshPort = null; shares = [ ]; }')
  eq(snippet({ autostart: false, shares: "/a:/mnt/a /b:/mnt/a" }), null)
  eq(snippet({ autostart: false, shares: "/a:/mnt/a /b:/data/a" }), '{ template = "shell"; autostart = false; memory = 1024; cores = 1; sshPort = null; shares = [ { source = "/a"; mountPoint = "/mnt/a"; tag = "a"; readOnly = true; } { source = "/b"; mountPoint = "/data/a"; tag = "a-2"; readOnly = true; } ]; }')
  eq(snippet({ shares: "~/src:/mnt/src:rw", template: "python", memory: "4096", cores: "2", sshPort: "2223", sshKey: KEY }), SNIPPET.replace("sshPort = 2222", "sshPort = 2223").replace('tag = "src";', 'tag = "src"; readOnly = false;'))
  eq(snippet({ name: "$(id)" }), null)
  eq(snippet({ shares: "/a:/nix" }), null)
  eq(Model.machineSnippet(form({}, "disposable"), rows, TEMPLATES, HOME, STATE_DIR), null)
  // No " \ or ${ can reach the line: every string in it comes from an allowlist.
  const line = snippet({ template: "python", memory: "4096", cores: "2", sshPort: "2223", shares: "~/src:/mnt/src", sshKey: KEY })
  ok(!/\\|\$\{/.test(line))
  eq((line.match(/"/g) || []).length % 2, 0)
})

test("parse(emit(f)) equals f's normalised fields, across the field space (#22)", () => {
  // The loose form parse(emit(f)) == f is false and always was: the parser
  // discards tags and returns canonical share paths, so equality holds against
  // f's NORMALISED fields, never against an arbitrary form object. Non-null for
  // every case is also what proves step 5's nixSafe guard unreachable for any
  // form a user can submit.
  const SHARES = [
    "",
    "/srv:/mnt/srv",
    "/a:/mnt/a /b:/mnt/b /c:/mnt/c",
    "/a:/mnt/a:ro /b:/mnt/b:rw /c:/mnt/c",
    "~/src:/mnt/src",
    "~/c++:/mnt/c++",
    "/a:/mnt/" + "x".repeat(65),
    "/a:/mnt/c++ /b:/mnt/c--",
  ]
  let checked = 0
  for (const template of ["shell", "python"]) {
    for (const autostart of [true, false]) {
      for (const [memory, cores] of [["256", "1"], ["131072", "64"]]) {
        for (const sshPort of ["", "1024", "65535"]) {
          for (const sshKey of ["", KEY]) {
            for (const shares of SHARES) {
              const f = form({ template, autostart, memory, cores, sshPort, sshKey, shares })
              const sn = Model.machineSnippet(f, rows, TEMPLATES, HOME, STATE_DIR)
              ok(sn, "emits: " + JSON.stringify({ template, memory, sshPort, shares }))
              const back = Model.parseMachineSnippet(sn)
              ok(back, "reads back: " + sn)
              eq(back.template, template)
              eq(back.autostart, autostart)
              eq(back.memory, parseInt(memory, 10))
              eq(back.cores, parseInt(cores, 10))
              eq(back.sshPort, sshPort === "" ? null : parseInt(sshPort, 10))
              eq(back.sshKey, Model.normalizeSshKey(sshKey))
              // shares come back as the source:mountPoint pairs parseShares
              // produced: ~ expanded, the guest path canonical, :rw retained.
              const want = Model.parseShares(shares, HOME, f.kind, STATE_DIR).shares
                .map(sh => sh.source + ":" + sh.mountPoint + (sh.readOnly ? "" : ":rw")).join(" ")
              eq(back.shares, want)
              checked++
            }
          }
        }
      }
    }
  }
  ok(checked === 2 * 2 * 2 * 3 * 2 * SHARES.length, "covered the cross product: " + checked)

  const again = Model.formFromRow(Object.assign({ kind: "permanent", name: "t1" },
    Model.parseMachineSnippet(snippet({})), { memory: "1024", cores: "1", sshPort: "" }))
  eq(Model.machineSnippet(again, rows, TEMPLATES, HOME, STATE_DIR), snippet({}))
})

test("parseMachineSnippet refuses anything outside the grammar", () => {
  for (const bad of [
    "",
    "{ }",
    '{ template = "shell"; }',
    SNIPPET.replace("autostart = true;", ""),
    SNIPPET.replace("memory = 4096", "memory = 4096 * 2"),
    SNIPPET.replace("modules = [ {", "modules = [ ./mine.nix {"),
    SNIPPET.replace("/mnt/src", "/nix/store"),
    SNIPPET.replace("/mnt/src", "/mnt/../src"),
    SNIPPET.replace('tag = "src"', 'tag = "ro-store"'),
    SNIPPET.replace("AAAAC3NzaC1lZDI1NTE5AAAAIGtestkey", 'x" ]; boot.loader = "y'),
    SNIPPET + " # comment",
    SNIPPET.replace("cores = 2", "cores = 999")
  ]) eq(Model.parseMachineSnippet(bad), null, bad)
})

test("formFromRow fixes the name and carries the row's fields", () => {
  const row = Model.rowByName(rows, "permanent", "p1")
  const f = Model.formFromRow(row)
  eq([f.editing, f.kind, f.name, f.template, f.memory, f.cores, f.sshPort, f.sshKey, f.shares], [true, "permanent", "p1", "python", "4096", "2", "2222", KEY, "/home/user/src:/mnt/src"])
  const d = Model.formFromRow(Model.rowByName(rows, "disposable", "alice"))
  eq([d.editing, d.kind, d.name, d.template], [true, "disposable", "alice", "shell"])
})

test("visibleFields: kind and agent decide what the form shows", () => {
  const keys = (f, state) => Model.visibleFields(f, state).map(x => x.key)
  eq(keys(Model.emptyForm("disposable"), { agent: "claude", aiAssist: true }), ["describe", "kind", "name", "template", "startNow"])
  eq(keys(Model.emptyForm("disposable"), { agent: "", aiAssist: true }), ["kind", "name", "template", "startNow"])
  eq(keys(Model.emptyForm("permanent"), { agent: "claude", aiAssist: false }), ["kind", "name", "template", "autostart", "memory", "cores", "advanced"])
  eq(keys(Model.formFromRow(Model.rowByName(rows, "disposable", "alice")), { agent: "claude", aiAssist: true }), ["template"])
  eq(keys(Model.formFromRow(Model.rowByName(rows, "permanent", "p1")), { agent: "claude", aiAssist: true }), ["template", "autostart", "memory", "cores", "advanced", "sshPort", "sshKey", "shares"])
  for (const f of Model.FORM_FIELDS) ok(f.key in Model.emptyForm(), f.key)
})

test("advanced: set from a row with SSH or shares, never emitted", () => {
  eq(Model.formFromRow(Model.rowByName(rows, "permanent", "p1")).advanced, true)
  eq(Model.formFromRow(Model.rowByName(rows, "disposable", "alice")).advanced, false)
  eq(Model.visibleFields(form({ advanced: true }), {}).map(x => x.key).slice(-4), ["advanced", "sshPort", "sshKey", "shares"])
  eq(Model.visibleFields(form({ advanced: false }), {}).map(x => x.key).slice(-1), ["advanced"])
  ok(!Model.machineSnippet(form({ advanced: true }), rows, TEMPLATES, HOME, STATE_DIR).includes("advanced"))
})

test("startAfterCreate: only a new disposable VM that asks for it", () => {
  const d = Object.assign(Model.emptyForm("disposable"), { name: " t1 " })
  eq(Model.startAfterCreate(d), "t1")
  eq(Model.startAfterCreate(Object.assign({}, d, { startNow: false })), "")
  eq(Model.startAfterCreate(Object.assign({}, d, { editing: true })), "")
  eq(Model.startAfterCreate(Object.assign({}, d, { kind: "permanent" })), "")
  eq(Model.startAfterCreate(null), "")
})

test("fieldIndexOf: the field's index, or 0", () => {
  const fields = Model.visibleFields(Model.emptyForm("disposable"), { agent: "claude", aiAssist: true })
  eq(Model.fieldIndexOf(fields, "name"), 2)
  eq(Model.fieldIndexOf(fields, "describe"), 0)
  eq(Model.fieldIndexOf(fields, "nope"), 0)
  eq(Model.fieldIndexOf(null, "name"), 0)
})

test("firstErrorIndex and formSummary", () => {
  const fields = Model.visibleFields(Object.assign(Model.emptyForm("permanent"), { advanced: true }), {})
  eq(Model.firstErrorIndex(fields, { shares: "x", name: "y" }), fields.findIndex(f => f.key === "name"))
  eq(Model.firstErrorIndex(fields, { shares: "x" }), fields.findIndex(f => f.key === "shares"))
  eq(Model.firstErrorIndex(fields, {}), -1)
  const editFields = Model.visibleFields(form({ editing: true }), {})
  eq(Model.hiddenFieldError(editFields, { name: "A name is required" }), "Name: A name is required")
  eq(Model.hiddenFieldError(fields, { name: "A name is required" }), "")
  eq(Model.formSummary(form()), "create t1 (permanent, shell)")
  eq(Model.formSummary(Model.formFromRow(Model.rowByName(rows, "disposable", "alice"))), "edit alice (disposable, shell)")
  eq(Model.optPath("p1"), "programs.nixarchy.services.microvm.machines.p1")
})

test("every ? sheet key label fits the key column (#9)", () => {
  for (const s of Model.SHORTCUTS) ok(s.keys.length <= 12, "too long for the key column: " + s.keys)
  const form = Model.SHORTCUTS.filter(s => s.group === "Form").map(s => s.keys + " = " + s.text)
  ok(form.includes("tab  ↓ = Next field"))
  ok(form.includes("shift+tab  ↑ = Previous field"))
})

test("focusTarget: a question owns the keyboard, whatever the mode (#25)", () => {
  for (const mode of ["list", "form", "review", "log"]) {
    eq(Model.focusTarget({ mode: mode, confirmOpen: true }), "confirm")
  }
  eq(Model.focusTarget({ mode: "list", confirmOpen: false }), "list")
  eq(Model.focusTarget({ mode: "form", confirmOpen: false }), "form")
  eq(Model.focusTarget({ mode: "review", confirmOpen: false }), "review")
  eq(Model.focusTarget({ mode: "log", confirmOpen: false }), "log")
  // An unknown mode falls back to the list, not to nothing.
  eq(Model.focusTarget({ mode: "nonsense", confirmOpen: false }), "list")
  eq(Model.focusTarget({}), "list")
  eq(Model.focusTarget(null), "list")
})

test("keysMatching filters by file or key, and takes a sequence wrapper (B1 cleanup)", () => {
  const keys = [{ file: "id_a.pub", key: "ssh-ed25519 AAAA1" }, { file: "work.pub", key: "ssh-ed25519 BBBB2" }]
  eq(Model.keysMatching(keys, "").length, 2)
  eq(Model.keysMatching(keys, "WORK")[0].file, "work.pub")
  eq(Model.keysMatching(keys, "ssh-ed25519 aaaa1").length, 1)
  eq(Model.keysMatching({ length: 1, 0: keys[0] }, "").length, 1)
  eq(Model.keysMatching(null, "x").length, 0)
})

test("a permanent VM removed but not yet applied frees its name for a new one (review)", () => {
  const removed = Model.permanentRows([], [], { machines: { p5: "removed" } })
  eq(Model.validateForm(form({ name: "p5" }), removed, TEMPLATES, HOME, STATE_DIR).errors.name, undefined)
  ok(errors({ name: "p1" }).name) // a VM that still has its line keeps its name
})

test("a :rw share is refused on the write path when nixarchy has no shares (#59, step 2)", () => {
  const f = Object.assign(Model.emptyForm("permanent"), { name: "p1", shares: "/srv/a:/a:rw" })
  const state = "/home/u/.local/state/nixarchy/microvm"
  const old = { upstreamOk: true, pkgScript: "/x/nixarchy-pkg", servicesRow: true, shares: false }
  eq(Model.machineSnippet(f, [], TEMPLATES, "/home/u", state, old), null)
  eq(Model.submitArgvs(f, [], TEMPLATES, "/home/u", state, old), null)
  const now = Object.assign({}, old, { shares: true })
  ok(/readOnly = false;/.test(Model.machineSnippet(f, [], TEMPLATES, "/home/u", state, now) || ""))
})

test("the Shares field: visibility matrix and submit for a disposable create", () => {
  const H = "/home/u", S = "/home/u/.local/state/nixarchy/microvm"
  const keys = (f, st) => Model.visibleFields(f, st).map(x => x.key)
  const create = { kind: "disposable", editing: false, name: "t1", template: "shell", shares: "~/src:/mnt/src", advanced: false }
  ok(keys(create, { shares: true }).includes("shares"))
  ok(!keys(create, { shares: false }).includes("shares"))
  ok(!keys(Object.assign({}, create, { editing: true }), { shares: true }).includes("shares"))
  ok(!keys({ kind: "permanent", advanced: false }, { shares: true }).includes("shares"))
  ok(keys({ kind: "permanent", advanced: true }, {}).includes("shares"))
  const on = { upstreamOk: true, shares: true }, off = { upstreamOk: true, shares: false }
  eq(Model.submitArgvs(create, [], TEMPLATES, H, S, on)[0].slice(-2), ["--share", "/home/u/src:/mnt/src:ro"])
  eq(Model.submitArgvs(create, [], TEMPLATES, H, S, off), [["nixarchy-vm", "create", "t1", "--template", "shell"]])
})

test("suggestName fills the first disposable gap and respects the name limit", () => {
  const rows = [
    { kind: "disposable", name: "shell-1" },
    { kind: "disposable", name: "shell-3" },
    { kind: "permanent", name: "shell-2" }
  ]
  eq(Model.suggestName("shell", rows), "shell-2")
  eq(Model.suggestName("shell", { ...rows, length: rows.length }), "shell-2")
  eq(Model.suggestName("python", rows), "python-1")
  eq(Model.suggestName("a".repeat(38), []), "a".repeat(38) + "-1")
  eq(Model.suggestName("a".repeat(39), []), "")
  eq(Model.suggestName("bad template", []), "")
  eq(Model.suggestName(undefined, []), "")
})

test("followSuggestion updates the old suggestion and keeps a user-entered name", () => {
  const rows = [{ kind: "disposable", name: "python-1" }]
  eq(Model.followSuggestion({ template: "python", name: "shell-1" }, "shell-1", rows), "python-2")
  eq(Model.followSuggestion({ template: "python", name: "my-vm" }, "shell-1", rows), "my-vm")
})

test("only a complete, known template moves the suggested name (#61 review)", () => {
  const rows = [{ kind: "disposable", name: "shell-1" }]
  // isTemplate is what CreateForm checks before following.
  ok(!Model.isTemplate("", TEMPLATES))
  ok(!Model.isTemplate("p", TEMPLATES))
  eq(Model.followSuggestion({ name: "shell-2", template: "python" }, "shell-2", rows), "python-1")
  eq(Model.followSuggestion({ name: "mine", template: "python" }, "shell-2", rows), "mine")
})
