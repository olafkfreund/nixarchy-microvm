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

test("O2: the legend names what the highlighted VM's keys do, and only then", () => {
  const legend = (name, state, view) => Model.rowLegend(at(EVERY, name), state || ALL, view || { active: true }).replace(/\u00a0/g, " ")
  ok(!/\S \S/.test(Model.rowLegend(at(EVERY, "up"), ALL, { active: true })), "a key and its word stay on one line")
  eq(legend("run"), "enter console   s stop   r restart   d duplicate   t secrets   l log   x delete   y copy name")
  eq(legend("off"), "enter console   s start   m edit   d duplicate   f agents   t secrets   l log   x delete   y copy name")
  eq(legend("9old"), "y copy name")
  eq(legend("up"), "enter console   s stop   r restart   m edit   d duplicate   l log   x delete   Y copy ssh   y copy name")
  eq(legend("down"), "s start   m edit   d duplicate   l log   x delete   y copy name")
  eq(legend("broken"), legend("down"))
  eq(legend("flake"), "s stop   r restart   l log   y copy name")
  // While another change runs, the keys that wait for it are not named.
  eq(legend("off", Object.assign({ mutating: true }, ALL)), "d duplicate   t secrets   l log   y copy name")
  // Row keys do nothing before a row is highlighted, or while p awaits a digit.
  eq(legend("off", ALL, { active: false }), "")
  eq(legend("off", ALL, { active: true, presetArmed: true }), "")
  eq(Model.rowLegend(null, ALL, { active: true }), "")
  for (const row of EVERY) ok(Model.rowLegend(row, ALL, { active: true }).length <= Model.WIDEST_ROW_LEGEND.length, row.name)
})

test("O2: the general keys, and the presets while one is awaited", () => {
  const acts = (actions, view) => Model.listLegend(actions, view).map(e => (e.key + " " + e.label).trim())
  const every = { create: true, assist: true, presetPick: true, apply: true }
  eq(acts(every, { log: true, showStopped: true }),
    ["c create", "i describe", "p preset", "a apply", "o log", "v overview", "z running only", "n sort by name", "? keys", "esc close"])
  eq(acts({ create: true }, { overview: true, showStopped: false, byName: true }),
    ["c create", "v list", "z show all", "n running first", "? keys", "esc close"])
  eq(acts({}, { showStopped: true }), ["v overview", "z running only", "n sort by name", "? keys", "esc close"])
  const armed = Model.listLegend(every, { presetArmed: true, presets: [{ label: "py" }, { label: "web" }] })
  eq(armed, [{ key: "1", label: "py" }, { key: "2", label: "web" }, { key: "esc", label: "cancel" }])
})

test("O7: what may be out of date is said in words", () => {
  const text = flags => Model.staleText(Model.staleList(flags))
  eq(text({}), "")
  eq(text({ vms: true }), "May be out of date: the last check of disposable VMs failed")
  eq(text({ units: true }), "May be out of date: the last check of permanent VMs failed")
  eq(text({ pending: true }), "May be out of date: the last check of queued changes failed")
  eq(text({ help: true }), "May be out of date: the last check of nixarchy's features failed")
  eq(text({ vms: true, units: true, pending: true }), "May be out of date: the last checks of disposable VMs, permanent VMs and queued changes failed")
})

test("O8: two orders, the same VM highlighted, and the hidden ones counted", () => {
  const vms = [disposable("b"), disposable("c", { running: true }), disposable("same")], lines = [line("a", 2222), line("same", 2223)]
  const units = [{ name: "a", active: "failed" }]
  const today = rowsOf(vms, lines, units), named = rowsOf(vms, lines, units, true)
  eq(today.map(r => r.name), ["c", "a", "b", "same", "same"])
  eq(named.map(r => r.key), ["permanent:a", "disposable:b", "disposable:c", "disposable:same", "permanent:same"])
  for (const row of today) {
    const c = Model.resolveCursor(named, row.key, today.indexOf(row))
    eq([c.key, named[c.index].key], [row.key, row.key])
  }
  eq(Model.shownRows(today, true).length, 5)
  eq(Model.shownRows(today, false).map(r => r.name), ["c"])
  eq(Model.footerText(today, 0), Model.footerText(today))
  eq(Model.footerText(today, 4), "5 VMs · 1 running · 4 hidden")
  const none = { everLoaded: true, reachable: true, showStopped: false }
  eq(Model.emptyText(none), "No running VMs")
  eq(Model.emptyText(Object.assign({ hidden: 3 }, none)), "No running VMs — press z to show all 3")
  eq(Model.emptyText(Object.assign({ hidden: 1 }, none)), "No running VMs — press z to show the other one")
})

test("O9: Enter right after an agent reply is ignored, and works again soon", () => {
  eq([0, 1, 699].map(ms => Model.enterTooSoon(1000, 1000 + ms)), [true, true, true])
  eq([700, 5000].map(ms => Model.enterTooSoon(1000, 1000 + ms)), [false, false])
  eq(Model.enterTooSoon(1000, 900), false)   // the clock went back
  eq(Model.enterTooSoon(0, 300), false)      // no reply yet
})

test("O10: every key a row or the footer names is on the ? sheet and in the README", () => {
  const readme = require("fs").readFileSync(require("path").join(__dirname, "../../README.md"), "utf8")
  const table = readme.slice(readme.indexOf("### The list"), readme.indexOf("### A question"))
  const inReadme = table.split("\n").filter(l => l.startsWith("| `")).map(l => l.split("|")[1]).join(" ").match(/`[^`]+`/g).map(k => k.slice(1, -1))
  const onSheet = Model.SHORTCUTS.filter(s => ["Move", "VM", "All VMs", "Panel"].includes(s.group)).map(s => s.keys.split(/\s+/)).flat()
  const every = { create: true, assist: true, presetPick: true, apply: true }
  const named = EVERY.map(r => Model.actionsFor(r, ALL).map(a => a.key)).flat().concat(Model.listLegend(every, { log: true }).map(e => e.key))
  for (const key of new Set(named)) {
    ok(onSheet.includes(key), key + " is not on the ? sheet")
    ok(inReadme.includes(key), key + " is not in the README")
  }
})

test("Review: a share the plugin cannot carry over withholds duplicate", () => {
  const rows = rowsOf([disposable("a", { shares: [{ host: "/srv/My Project", guest: "/mnt/a", mode: "rw" }] }),
    disposable("b", { shares: [{ host: "/srv/ok", guest: "/mnt/a", mode: "rw" }, { host: "/srv/ok2", guest: "/mnt/b", mode: "new" }] }),
    disposable("c", { shares: [{ host: "/srv/ok", guest: "/mnt/a", mode: "rw" }] }), disposable("d", { shares: [] })])
  eq(rows.filter(r => verbs(r).includes("duplicate")).map(r => r.name), ["c", "d"])
})

test("Review: a long number at the end of a name counts on", () => {
  const next = n => { const rows = rowsOf([disposable(n)]); return Model.duplicateForm(rows[0], rows).name }
  eq(next("web-999999"), "web-1000000")
  eq(next("web-1000000"), "web-1000001")
})

test("Review: hidden counts what z hides, never what the filter hides", () => {
  const rows = rowsOf([disposable("run", { running: true }), disposable("off")], [line("bad", 2222), line("new", 2223)], [{ name: "bad", active: "failed" }])
  const pending = rows.map(r => Object.assign({}, r, { pending: r.name === "new" }))
  eq(Model.hiddenCount(pending, true), 0)
  eq(Model.hiddenCount(pending, false), 3)   // stopped, failed and pending
  const shown = Model.filterRows(Model.shownRows(pending, false), "nothing-matches")
  eq(shown.length, 0)
  eq(Model.footerText(pending, Model.hiddenCount(pending, false)), "4 VMs · 1 running · 1 pending · 3 hidden")
})

test("Review: on a short screen the row legend goes before the list does", () => {
  // height, chrome with the legend, the list's natural height, the least it keeps
  eq(Model.legendFits(0, 300, 500, 160), true)      // not sized yet
  eq(Model.legendFits(900, 300, 500, 160), true)
  eq(Model.legendFits(600, 300, 2000, 160), true)   // a long list scrolls; the legend stays
  eq(Model.legendFits(400, 300, 500, 160), false)
  eq(Model.legendFits(400, 300, 100, 160), true)    // a short list that fits anyway
})
