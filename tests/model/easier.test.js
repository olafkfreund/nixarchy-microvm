const { test, eq, ok, Model } = require("../harness.js")
const THEMES = require("../fixtures/theme-colors.json")

// Release 2 of the December roadmap (#74).

const HOME = "/home/u"
const PKG = "/x/nixarchy-pkg"
const ALL = { upstreamOk: true, pkgScript: PKG, shares: true, secrets: true, servicesRow: true, pendingUnsure: false, forwarding: ["ssh", "gpg"], agent: "claude" }
const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGtestkey"
const P = "programs.nixarchy.services.microvm.machines."
const NOTHING = { ok: true, neverApplied: false, machines: {}, service: false }

function disposable(name, more) {
  return Object.assign({ name: name, template: "shell", running: false }, more)
}
function line(name, port, shares) {
  return "  " + P + name + ' = { template = "shell"; autostart = false; memory = 2048; cores = 2; sshPort = ' + port + "; shares = [ " + (shares ? shares + " " : "") + "]; " +
    'modules = [ { users.users.dev.openssh.authorizedKeys.keys = [ "' + KEY + '" ]; } ]; };  #@opt ' + P + name
}
function rowsOf(vms, lines, units, byName) {
  return Model.rowsFor(Model.disposableRows(Model.parseVmList(JSON.stringify(vms || [])))
    .concat(Model.permanentRows(units || [], Model.parseMachineLines((lines || []).join("\n")), NOTHING, false)), HOME, byName)
}
const at = (rows, name) => rows.find(r => r.name === name)
const verbs = (row, state) => Model.actionsFor(row, state || ALL).map(a => a.verb)

// Every kind and runtime the list can hold, with everything switched on.
const EVERY = rowsOf([disposable("run", { running: true }), disposable("off"), disposable("9old")],
  [line("up", 2222), line("down", 2223), line("broken", 2224)],
  [{ name: "up", active: "active" }, { name: "broken", active: "failed" }, { name: "flake", active: "active" }])

function rgb(hex) {
  return { r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 }
}
function luminance(c) {
  const f = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const mix = (a, b, share) => ({ r: a.r * share + b.r * (1 - share), g: a.g * share + b.g * (1 - share), b: a.b * share + b.b * (1 - share) })

test("O4: secondary text is readable on every shipped theme, and never stronger than the text", () => {
  eq(THEMES.length, 25)
  for (const theme of THEMES) {
    const text = rgb(theme.text), background = rgb(theme.background)
    const got = Model.secondaryText(text, background)
    ok(contrast(got, background) >= 4.5, theme.name + " plain")
    ok(contrast(got, mix(text, background, 0.12)) >= 4.5, theme.name + " highlighted")
    ok(contrast(got, background) <= contrast(text, background), theme.name + " is stronger than the text")
  }
  // A theme whose own text is too weak: secondary text can only equal it.
  const weak = { r: 0.5, g: 0.5, b: 0.5 }
  eq(Model.secondaryText(weak, { r: 0.4, g: 0.4, b: 0.4 }), weak)
})

test("O3: no two actions of a row share an icon", () => {
  for (const row of EVERY) {
    const icons = Model.actionsFor(row, ALL).map(a => a.glyph)
    eq(new Set(icons).size, icons.length, row.name)
  }
})

test("O5: a duplicate copies the settings and nothing else", () => {
  const rows = rowsOf([disposable("web", { template: "python", owner: "bot", secrets: ["TOKEN"], shares: [{ host: "/srv/a", guest: "/mnt/a", mode: "rw" }, { host: "/srv/b", guest: "/mnt/b", mode: "ro" }] })],
    [line("p1", 2222, '{ source = "/srv/a"; mountPoint = "/mnt/a"; tag = "a"; readOnly = false; }')])
  const d = Model.duplicateForm(at(rows, "web"), rows)
  eq(d, Object.assign(Model.emptyForm("disposable"), { name: "web-2", template: "python", shares: "/srv/a:/mnt/a:rw /srv/b:/mnt/b" }))
  const p = Model.duplicateForm(at(rows, "p1"), rows)
  eq(p, Object.assign(Model.emptyForm("permanent"), { name: "p1-2", autostart: false, memory: "2048", cores: "2",
    sshPort: "2223", sshKey: KEY, shares: "/srv/a:/mnt/a:rw", advanced: true }))
  ok(!p.editing && p.baseLine === undefined)
  // Nothing the form refuses, so Enter works at once.
  eq(Model.validateForm(p, rows, [{ name: "shell", label: "Shell", note: "" }], HOME, "/home/u/.local/state/nixarchy/microvm", ALL).errors, {})
})

test("O5: a duplicate takes the next free name and port", () => {
  const rows = rowsOf([disposable("web"), disposable("web-2"), disposable("a".repeat(40))], [line("p1", 2222), line("p2", 2223), line("top", 65535), line("none", "null")])
  const name = n => Model.duplicateForm(at(rows, n), rows).name
  eq(name("web"), "web-3")
  eq(name("web-2"), "web-3")
  eq(name("a".repeat(40)), "")   // too long with a number: the user names it
  const port = n => Model.duplicateForm(at(rows, n), rows).sshPort
  eq([port("p1"), port("top"), port("none")], ["2224", "", ""])
})

test("O5: duplicate is offered only where the settings can be reproduced", () => {
  eq(EVERY.filter(r => verbs(r).includes("duplicate")).map(r => r.name).sort(), ["broken", "down", "off", "run", "up"])
  const shared = rowsOf([disposable("web", { shares: [{ host: "/srv/a", guest: "/mnt/a", mode: "ro" }] }), disposable("odd", { template: "../x" })])
  ok(verbs(at(shared, "web")).includes("duplicate"))
  ok(!verbs(at(shared, "web"), Object.assign({}, ALL, { shares: false })).includes("duplicate"), "shares would be lost unseen")
  ok(!verbs(at(shared, "odd")).includes("duplicate"))
  const hand = rowsOf([], ["  " + P + 'h = { template = "shell"; modules = [ ./mine.nix ]; };  #@opt ' + P + "h"])
  ok(!verbs(hand[0]).includes("duplicate"))
  ok(!verbs(at(EVERY, "up"), Object.assign({}, ALL, { pkgScript: "" })).includes("duplicate"))
  // Opening a form changes nothing, so it does not wait for the lock.
  ok(Model.actionFor(at(EVERY, "off"), Object.assign({ mutating: true }, ALL), "duplicate").enabled)
})

test("O6: the port is on the row, and Y copies exactly what the console runs", () => {
  eq(EVERY.map(r => Model.portText(r)).filter(Boolean).sort(), ["SSH port 2222", "SSH port 2223", "SSH port 2224"])
  for (const row of EVERY) {
    eq(verbs(row).includes("copySsh"), row.kind === "permanent" && verbs(row).includes("console"), row.name)
  }
  eq(Model.verbForKey(at(EVERY, "up"), ALL, "Y"), "copySsh")
  eq(Model.verbForKey(at(EVERY, "up"), ALL, "y"), "copy")

  const { execFileSync } = require("child_process")
  const keys = [{ file: "id_x.pub", key: KEY }]
  for (const [home, known] of [["/home/u", keys], ["/home/u", []], ["/home/o'brien and co", keys]]) {
    const text = Model.sshCommandText(2222, KEY, known, home)
    const args = execFileSync("sh", ["-c", "printf '%s\\n' " + text], { encoding: "utf8" }).trimEnd().split("\n")
    const console = Model.sshArgv(2222, KEY, known, home, "up")
    eq(console.slice(-args.length), args)
    eq(args[0], "ssh")
  }
  eq(Model.sshCommandText(2222, KEY, [], HOME), "ssh -p 2222 dev@localhost")
  eq(Model.sshCommandText("", KEY, [], HOME), "")
  eq(Model.copyTextArgv("ssh -p 1"), ["wl-copy", "--trim-newline", "--", "ssh -p 1"])
  eq(Model.copyTextArgv(""), null)
})
