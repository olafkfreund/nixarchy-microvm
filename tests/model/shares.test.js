const fs = require("fs")
const path = require("path")
const { test, eq, ok, Model, TEMPLATES, SNIPPET } = require("../harness.js")

const HOME = "/home/user"
const STATE_DIR = "/srv/vm-state/nixarchy/microvm"
const parse = (value, kind = "disposable") => Model.parseShares(value, HOME, kind, STATE_DIR)

test("shares default to read-only and accept explicit ro and rw modes", () => {
  eq(parse("/a:/work/a /b:/work/b:ro /c:/work/c:rw").shares, [
    { source: "/a", mountPoint: "/work/a", readOnly: true },
    { source: "/b", mountPoint: "/work/b", readOnly: true },
    { source: "/c", mountPoint: "/work/c", readOnly: false }
  ])
  for (const value of ["/a:/work:ro:rw", "/a:/work:", "/a:/work:rx"]) ok(parse(value).error, value)
})

test("only disposable VMs have a four-share limit", () => {
  const four = "/a:/work/a /b:/work/b /c:/work/c /d:/work/d"
  const five = four + " /e:/work/e"
  eq(parse(four).shares.length, 4)
  ok(parse(five).error)
  eq(parse(five, "permanent").shares.length, 5)
})

test("host shares refuse protected ancestors and descendants at component boundaries", () => {
  for (const source of ["~", HOME + "//", "~/.ssh/x", "~/.config", "/etc//ssh/", "/etc", "/", "/home", STATE_DIR + "/t1", "/srv/vm-state"]) {
    ok(parse(source + ":/work").error, source)
  }
  eq(Model.refusedShare("~", HOME, STATE_DIR), "share source is your home directory")
  eq(Model.refusedShare("/etc//ssh/", HOME, STATE_DIR), "share source overlaps /etc/ssh")
  eq(Model.refusedShare("/srv/vm-state/nixarchy//microvm/t1", HOME, STATE_DIR + "//"), "share source overlaps " + STATE_DIR)
  for (const source of ["/etc/ssh-extra", "~/src", "/srv/ok", HOME + "/.ssh-extra", STATE_DIR + "-extra"]) {
    ok(parse(source + ":/work").shares, source)
  }
})

test("only new writes refuse guest overlaps, and only disposable guests refuse plus", () => {
  for (const guest of ["/", "/mnt", "/mnt/host/x", "/mnt/.work", "/mnt/.share", "/nix", "/proc", "/sys", "/dev", "/run", "/etc/x"]) {
    ok(parse("/srv/ok:" + guest).error, guest)
    ok(parse("/srv/ok:" + guest, "permanent").error, guest)
  }
  ok(parse("/srv/ok:/work+").error)
  ok(parse("/srv/ok:/work+", "permanent").shares)
  ok(parse("/srv/ok:/etc-extra").shares)
  const legacy = SNIPPET.replace("/home/user/src", "/srv").replace("/mnt/src", "/etc/data")
  eq(Model.parseMachineSnippet(legacy).shares, "/srv:/etc/data")
})

test("the form, snippet and submission refuse the configured VM state directory", () => {
  const shares = STATE_DIR + "/t1:/work"
  const permanent = Object.assign(Model.emptyForm("permanent"), { name: "box", shares })
  const permanentFeatures = { upstreamOk: true, pkgScript: "/x" }
  eq(Model.validateForm(permanent, [], TEMPLATES, HOME, STATE_DIR).errors.shares, "share source overlaps " + STATE_DIR)
  eq(Model.machineSnippet(permanent, [], TEMPLATES, HOME, STATE_DIR), null)
  eq(Model.submitArgvs(permanent, [], TEMPLATES, HOME, STATE_DIR, permanentFeatures), null)

  const disposable = Object.assign(Model.emptyForm("disposable"), { name: "box", shares })
  const disposableFeatures = { upstreamOk: true, shares: true }
  ok(Model.validateForm(disposable, [], TEMPLATES, HOME, STATE_DIR, disposableFeatures).errors.shares)
  ok(Model.validateForm(disposable, [], TEMPLATES, HOME, STATE_DIR).ok)
  eq(Model.submitArgvs(disposable, [], TEMPLATES, HOME, STATE_DIR, disposableFeatures), null)
})

test("agent and preset shares reject path delimiters without partially applying the list", () => {
  for (const share of [
    { source: "/srv", mountPoint: "/work:rw" },
    { source: "/srv:rw", mountPoint: "/work" },
    { source: "/srv/data set", mountPoint: "/work" },
    { source: "/srv", mountPoint: "/work\tdata" }
  ]) {
    const reply = { shares: [{ source: "/a", mountPoint: "/b" }, share] }
    const form = Object.assign(Model.emptyForm("permanent"), { shares: "/existing:/work:rw" })
    eq(Model.applyAgentReply(reply, form), { form, reasoning: "", rejected: ["shares"] })
    eq(Model.parsePreset(JSON.stringify(reply)).ok, false)
    eq(Model.presetForm({ reply, label: "Test preset" }).shares, "")
  }
})

test("the refusal lists match nixarchy upstream", () => {
  // Verbatim data/microvm-refused-shares.nix from nixarchy commit f5659a91.
  const fixture = fs.readFileSync(path.join(__dirname, "../fixtures/microvm-refused-shares.nix"), "utf8")
  const read = (key) => {
    const list = fixture.match(new RegExp(key + " = \\[([^\\]]*)\\];"))[1]
    return [...list.matchAll(/"([^"]*)"/g)].map(m => m[1])
  }
  eq(Model.REFUSED_SHARES, { home: read("home"), absolute: read("absolute") })
})
