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
  return "  " + P + name + ' = { template = "shell"; autostart = false; memory = 2048; cores = 2; sshPort = ' + port + "; shares = [ " + (shares || "") + " ]; " +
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
