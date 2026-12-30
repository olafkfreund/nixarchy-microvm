const { test, eq, ok, Model, LIST_TEXT, LIST_JSON, TEMPLATES_TEXT, TEMPLATES_JSON, UNITS_JSON, PATH, SNIPPET, APPS_NIX, PENDING_JSON } = require("../harness.js")

test("parseVmList reads JSON only and preserves the state directory", () => {
  eq(Model.parseVmList(LIST_TEXT), [])
  const json = Model.parseVmList(LIST_JSON)
  eq(json.map(v => [v.name, v.template, v.running]), [["alice", "shell", false], ["bob", "python", true]])
  eq(json[1].dir, "/home/user/.local/state/nixarchy/microvm/bob")
  ok(!Model.isJsonList(LIST_TEXT))
  ok(Model.isJsonList("  " + LIST_JSON))
})

test("parseVmList preserves single-line owner labels and rejects invalid metadata", () => {
  eq(Model.parseVmList(LIST_JSON).map(v => v.owner), ["", ""])
  const valid = ["agent.session-1", "Agent α", "  <b>agent</b> & helper  "]
  const invalid = [null, false, 42, {}, ["agent"], "", "   ", "agent\nnext", "agent\r",
    "\tagent", "a\u0000b", "a\u007fb", "a\u0085b", "a\u2028b", "a\u2029b", "a\u202eb", "a\u2066b"]
  const raw = JSON.stringify(valid.concat(invalid).map(owner => ({ name: "vm", owner })))
  eq(Model.parseVmList(raw).map(v => v.owner), valid.concat(invalid.map(() => "")))
})

test("isTooOldList spots non-JSON output from an old nixarchy", () => {
  ok(Model.isTooOldList(LIST_TEXT))
  ok(Model.isTooOldList("No VMs yet.\n"))
  ok(!Model.isTooOldList(LIST_JSON))
  ok(!Model.isTooOldList("  []\n"))
  ok(!Model.isTooOldList(" \n"))
  ok(Model.isTooOldList("[not json"))
  ok(Model.isTooOldList('{"name":"x"}'))
})

test("parseVmList returns [] for no VMs, garbage, and rows it cannot act on", () => {
  eq(Model.parseVmList("No VMs yet. 'nixarchy vm create <name>' to make one.\n"), [])
  eq(Model.parseVmList(""), [])
  eq(Model.parseVmList(undefined), [])
  eq(Model.parseVmList("[not json"), [])
  eq(Model.parseVmList('{"name":"x"}'), [])
  eq(Model.parseVmList("  bad name        template=shell      stopped\n"), [])
  eq(Model.parseVmList(JSON.stringify([{ name: "a;b", template: "shell", running: false }])), [])
  eq(Model.parseVmList(JSON.stringify([{ name: "ok", template: "$(id)", running: "yes" }])), [{ name: "ok", template: "?", running: false, dir: "", shares: [], sharesUnread: false, secrets: [], forwarding: [], owner: "", timing: null }])
})

test("parseTemplates reads JSON only", () => {
  const templates = Model.parseTemplates(TEMPLATES_JSON)
  eq(Model.parseTemplates(TEMPLATES_TEXT), [])
  eq(templates.map(t => t.name), ["shell", "python"])
  eq(templates[0].label, "Shell")
  ok(templates[0].note.indexOf("throwaway prompt") !== -1)
  eq(templates[1].note, "python3 and uv, 3 GiB of RAM.")
  eq(Model.parseTemplates(""), [])
  eq(Model.parseTemplates("Templates:\n"), [])
  eq(Model.templateNames(templates), ["shell", "python"])
})

test("parseUnits keeps the instance name and the two state words", () => {
  eq(Model.parseUnits(UNITS_JSON), [
    { name: "p1", active: "active", sub: "running" },
    { name: "p2", active: "failed", sub: "failed" },
    { name: "p3", active: "inactive", sub: "dead" }
  ])
  eq(Model.parseUnits(""), [])
  eq(Model.parseUnits("[]"), [])
  eq(Model.parseUnits(JSON.stringify([{ unit: "sshd.service", active: "active" }, { unit: "microvm@a b.service", active: "active" }])), [])
})

test("parseMachineLines tells our lines from the ones it must not touch", () => {
  const lines = Model.parseMachineLines(APPS_NIX)
  eq(lines.map(l => [l.name, l.ownership]), [
    ["p1", "managed"],                // the full grammar, as opt set wrote it
    ["p4", "managed-unsupported"],   // a hand-added `modules = [ ./mine.nix ]`
    ["p7", "managed-unsupported"]    // the marker says p7, the assignment says p6
  ])
  // p5 is commented out: nixarchy would not build it, so it is not a row.
  ok(!lines.some(l => l.name === "p5"))
  ok(lines[0].line.indexOf("#@opt " + PATH + "p1") !== -1)
  eq(Model.parseMachineLines(""), [])
  eq(Model.parseMachineLines("{ pkgs, ... }:\n{\n}\n"), [])
})

test("parseMachineLines keeps mixed share modes and the SSH key", () => {
  const read = (snippet) => Model.parseMachineLines("  " + PATH + "p1 = " + snippet + ";  #@opt " + PATH + "p1")[0]
  const tag = 'tag = "src";'
  const old = read(SNIPPET)
  eq(old.fields.shares, "/home/user/src:/mnt/src")
  const explicit = SNIPPET.replace(tag, tag + " readOnly = true;")
  eq(read(explicit).fields.shares, old.fields.shares)

  const mixed = read(explicit.replace(' } ]; modules', ' } { source = "/srv"; mountPoint = "/mnt/data"; tag = "data"; readOnly = false; } ]; modules'))
  eq(mixed.ownership, "managed")
  eq(mixed.fields.shares, "/home/user/src:/mnt/src /srv:/mnt/data:rw")
  eq(mixed.fields.sshKey, old.fields.sshKey)
  eq(read(SNIPPET.replace(tag, tag + " extra = true;")).ownership, "managed-unsupported")
})

test("parsePending takes nixarchy-pkg's answer and nothing else", () => {
  const p = Model.parsePending(PENDING_JSON)
  eq(Object.assign({}, p, { machines: Object.assign({}, p.machines) }), { ok: true, neverApplied: false, machines: { p1: "added" }, service: true, writing: false })
  eq(Model.parsePending('{"ok":false,"error":"no apps.nix"}').ok, false)
  eq(Model.parsePending("").ok, false)
  eq(Object.keys(Model.parsePending("garbage").machines), [])
  eq(Object.keys(Model.parsePending(JSON.stringify({ ok: true, changes: [{ marker: "opt:services.foo" }] })).machines), [])
})


test("stripAnsi removes colour, OSC and \\r redraws", () => {
  eq(Model.stripAnsi("\x1b[32m [ OK ]\x1b[0m done"), " [ OK ] done")
  eq(Model.stripAnsi("\x1b]0;title\x07text"), "text")
  eq(Model.stripAnsi("10%\r50%\r100% complete"), "100% complete")
  eq(Model.stripAnsi("line\r"), "line")
})

test("capLine cuts at 2 KB", () => {
  eq(Model.capLine("short"), "short")
  const long = Model.capLine("x".repeat(5000))
  eq(long.length, 2048)
  ok(long.endsWith("…"))
})

test("errorText picks the CLI's own refusal over its progress", () => {
  eq(Model.errorText("building…\nnixarchy-vm: 'a' is already running.\n"), "'a' is already running.")
  eq(Model.errorText("Failed to start microvm@p1.service: Interactive authentication required.\n"), "Failed to start microvm@p1.service: Interactive authentication required.")
  eq(Model.errorText("\x1b[31msome text\x1b[0m"), "some text")
  eq(Model.errorText(""), "")
})

test("parseSshKeys lists ~/.ssh/*.pub lines that are keys, by file", () => {
  const raw = "id_ed25519.pub\tssh-ed25519 AAAAC3Nza me@host\nid_rsa.pub\tssh-rsa AAAAB3Nza\nbroken.pub\tnot a key\nno-tab\n"
  eq(Model.parseSshKeys(raw), [{ file: "id_ed25519.pub", key: "ssh-ed25519 AAAAC3Nza" }, { file: "id_rsa.pub", key: "ssh-rsa AAAAB3Nza" }])
  eq(Model.parseSshKeys(""), [])
  eq(Model.sshKeysArgv("/home/user/")[1], "/home/user/.ssh")
  eq(Model.sshKeysArgv(""), null)
  ok(Model.sshKeysArgv("/h").includes("\\n%f\\t"), "newline before each name, so a key file without a final newline cannot swallow the next")
  eq(Model.parseSshKeys("\na.pub\tssh-ed25519 AAAAC3Nza\nb.pub\tssh-rsa AAAAB3Nza c\n").length, 2)
})

test("writerError reads nixarchy-pkg's {ok:false,error} and nothing else", () => {
  eq(Model.writerError('{"ok":false,"error":"p1 is already in apps.nix -- remove it first"}'), "p1 is already in apps.nix -- remove it first")
  eq(Model.writerError('{"ok":true,"message":"set …"}'), "")
  eq(Model.writerError("enabled microvm in services.nix (1 queued)\n"), "")
  eq(Model.writerError(""), "")
})

test("a line an earlier version wrote reads back as managed (#22)", () => {
  const PATH = "programs.nixarchy.services.microvm.machines."
  const line = (name, tag) => "  " + PATH + name + " = { template = \"shell\"; autostart = false; " +
    "memory = 1024; cores = 1; sshPort = null; shares = [ { source = \"/home/user/x\"; " +
    "mountPoint = \"/mnt/x\"; tag = \"" + tag + "\"; } ]; };  #@opt " + PATH + name
  const at = (nix, name) => Model.parseMachineLines(nix).filter(m => m.name === name)[0]

  // Tags this emitter can no longer produce, but an earlier one did.
  eq(at(line("a", "c++"), "a").ownership, "managed")
  ok(at(line("a", "c++"), "a").fields, "and its fields are usable")
  eq(at(line("b", "x".repeat(100)), "b").ownership, "managed")

  // A .. on the host side stays readable too: the line still means what it
  // meant, and only a save of it is refused.
  const dots = "  " + PATH + "c = { template = \"shell\"; autostart = false; memory = 1024; " +
    "cores = 1; sshPort = null; shares = [ { source = \"/home/user/../etc\"; " +
    "mountPoint = \"/mnt/x\"; tag = \"x\"; } ]; };  #@opt " + PATH + "c"
  eq(at(dots, "c").ownership, "managed")

  // Still refused: a builtin tag, and a tag carrying a quote.
  eq(at(line("d", "ro-store"), "d").ownership, "managed-unsupported")
  eq(at(line("e", 'a\\"b'), "e").ownership, "managed-unsupported")
})

test("names from Object.prototype are rows, not prototype members (#22)", () => {
  const P = "programs.nixarchy.services.microvm.machines."
  const NAMES = ["constructor", "toString", "valueOf", "hasOwnProperty", "__proto__"]
  const nix = NAMES.map(n => "  " + P + n + " = { template = \"shell\"; };  #@opt " + P + n).join("\n")

  // Before Object.create(null), seen["constructor"] was truthy on a fresh {} and
  // the line the plugin had just written became invisible: a declared machine
  // the UI denied existed, unreachable for edit or delete.
  eq(Model.parseMachineLines(nix).map(m => m.name), NAMES)

  const units = NAMES.map(n => ({ name: n, active: "active" }))
  eq(Model.permanentRows(units, [], null).map(r => r.name), NAMES)

  // And byName[name].runtime = … no longer assigns onto the Object constructor,
  // which in a .pragma library singleton would outlive the call.
  eq(Object.prototype.runtime, undefined)
  eq(Object.prototype.pending, undefined)
  eq(({}).constructor.runtime, undefined)
})

test("sanitize drops the code points that reorder text (#37)", () => {
  // U+202E renders "rm <override>gnp.txt" as "rm txt.png" — a line that lies.
  eq(Model.errorText("error: rm ‮gnp.txt"), "rm gnp.txt")
  for (const cp of ["‪", "‫", "‬", "‭", "‮",
                    "⁦", "⁧", "⁨", "⁩"]) {
    eq(Model.sanitize("a" + cp + "b", 64), "ab")
  }
  // Separators break a one-line field into two.
  eq(Model.sanitize("a b", 64), "ab")
  eq(Model.sanitize("a b", 64), "ab")
  // Kept on purpose: these mark direction and cannot reorder.
  eq(Model.sanitize("a‎b", 64), "a‎b")
  eq(Model.sanitize("a‏b", 64), "a‏b")
})

test("parseVmList keeps well-formed shares and secret names, drops the rest", () => {
  const raw = JSON.stringify([{ name: "a", template: "shell", running: false, dir: "/d",
    shares: [{ host: "/home/u/src", guest: "/mnt/src", mode: "ro" }, { host: "/srv", guest: "/mnt/s", mode: "rw" },
      { host: "rel", guest: "/mnt/x", mode: "ro" }, { host: "/a", guest: "/mnt/../x", mode: "ro" },
      { host: "/a", guest: "/mnt//x", mode: "ro" }, { host: "/a", guest: "/mnt/y", mode: "wx" }, null],
    secrets: ["TOKEN", "_a1", "1bad", "a-b", "x y"] }])
  const vm = Model.parseVmList(raw)[0]
  eq(vm.shares, [{ host: "/home/u/src", guest: "/mnt/src", mode: "ro" }, { host: "/srv", guest: "/mnt/s", mode: "rw" }])
  eq(vm.secrets, ["TOKEN", "_a1"])
  const row = Model.disposableRows([vm])[0]
  eq(row.shares, "/home/u/src:/mnt/src /srv:/mnt/s:rw")
  eq(row.secrets, ["TOKEN", "_a1"])
  eq(Model.baseRow("permanent", "p").secrets, [])
})
