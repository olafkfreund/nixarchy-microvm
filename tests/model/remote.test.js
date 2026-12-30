const cp = require("child_process")
const fs = require("fs")
const os = require("os")
const path = require("path")
const { test, eq, ok, Model } = require("../harness.js")

// Release 3 of the December roadmap (#76). Every host name here is invented.

function inFolder(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "microvm-remote-"))
  try { fn(dir) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}
const run = argv => cp.spawnSync(argv[0], argv.slice(1), { encoding: "utf8" })

// ---- step 1: names and the hosts file

test("parseSshConfig offers plain names only", () => {
  const c = Model.parseSshConfig([
    "# Host commented", "Host box media", "  HostName 10.0.0.1", "HOST=lab", "host = \"quoted\" b.example.org",
    "Host * !not web-* a?c", "Host mixed *.lan last", "Match host secret exec \"touch /tmp/x\"", "  User u",
    "Host -oProxyCommand=x", "Host 'odd' a/b a@b $(id) ünï", "HostName nope", "Host tail # note", "Host box"].join("\n"))
  eq(c.names, ["box", "media", "lab", "quoted", "b.example.org", "mixed", "last", "tail"])
  eq(c.includes, [])
  eq(Model.parseSshConfig("").names, [])
  eq(Model.parseSshConfig("Host a\r\nHost b\r\n").names, ["a", "b"])
  ok(Model.isHostName("a".repeat(253)) && !Model.isHostName("a".repeat(254)))
  for (const bad of ["", "-a", "a b", "a'b", "a\n", "a%h", null, undefined]) ok(!Model.isHostName(bad), String(bad))
})

test("includes: home, absolute and relative, a wildcard only in the last part", () => {
  const c = Model.parseSshConfig("Include ~/x/*.conf /etc/one rel conf.d/*\ninclude=\"/with space/a\"")
  eq(c.includes, ["~/x/*.conf", "/etc/one", "rel", "conf.d/*", "/with space/a"])
  eq(Model.sshInclude("/home/u", "~/x/*.conf"), { dir: "/home/u/x", name: "*.conf" })
  eq(Model.sshInclude("/home/u", "/etc/one"), { dir: "/etc", name: "one" })
  eq(Model.sshInclude("/home/u", "conf.d/*"), { dir: "/home/u/.ssh/conf.d", name: "*" })
  for (const bad of ["~other/x", "/a/*/b", "%d/x", "${HOME}/x", "/a/", "", "/a[1]/b", "/a\\b/c", "-x/../y\n"])
    eq(Model.sshInclude("/home/u", bad), null, bad)
  eq(Model.sshInclude("", "rel"), null)
  eq(Model.sshConfigArgv(""), null)
  eq(Model.sshIncludeArgv("/home/u", []), null)
  eq(Model.sshIncludeArgv("/home/u", ["%d/x"]), null)
})

test("the two reads find what ssh would, one level deep and bounded", () => {
  inFolder(home => {
    const ssh = path.join(home, ".ssh")
    fs.mkdirSync(path.join(ssh, "conf.d/deep"), { recursive: true })
    const put = (f, t) => fs.writeFileSync(path.join(ssh, f), t)
    put("config", "Include conf.d/* one ~/.ssh/none\nHost main\n")
    put("one", "Host one\nInclude two\n")
    put("two", "Host two\n")
    put("conf.d/a", "Host inc-a\n")
    put("conf.d/.hidden", "Host hidden\n")
    put("conf.d/deep/x", "Host deep\n")
    put("conf.d/full", "Host full\n" + "#".repeat(65536 - 10))
    put("conf.d/over", "Host over\n" + "#".repeat(65536))
    fs.symlinkSync(path.join(ssh, "two"), path.join(ssh, "conf.d/link"))
    const first = Model.parseSshFiles(run(Model.sshConfigArgv(home)).stdout)
    eq(first.names, ["main"])
    const second = Model.parseSshFiles(run(Model.sshIncludeArgv(home, first.includes)).stdout)
    eq(second.names.sort(), ["full", "inc-a", "one", "two"])
    eq(second.skipped, 1)
    // A wildcard in one include does not reach into a folder another one names.
    const both = Model.parseSshFiles(run(Model.sshIncludeArgv(home, ["o*", "conf.*", "conf.d/a"])).stdout)
    eq(both.names.sort(), ["inc-a", "one"])
    eq(run(Model.sshConfigArgv(path.join(home, "none"))).stdout, "")
  })
  const files = n => Array.from({ length: n }, (_, i) => "\x1e/f\x1fHost h" + i + "\n").join("")
  eq(Model.parseSshFiles(files(33)).names.length, 32)
  eq(Model.parseSshFiles(files(33)).skipped, 1)
})

test("the hosts file: read back exactly, and never written over a line it cannot read", () => {
  eq(Model.hostsFileText(["media", "box", "box"]), "box\nmedia\n")
  eq(Model.hostsFileText([]), "")
  eq(Model.parseHostsFile(Model.hostsFileText(["media", "box"])), { on: ["box", "media"], clean: true })
  eq(Model.parseHostsFile(""), { on: [], clean: true })
  eq(Model.parseHostsFile("box\n\n"), { on: ["box"], clean: true })
  for (const text of ["# mine\nbox\n", "box\n-bad\n", "box extra\n", "box\r\n"]) ok(!Model.parseHostsFile(text).clean, text)
  eq(Model.parseHostsFile("# mine\nbox\n").on, ["box"])
})

test("hostRows: this machine first, a turned-on name that left the file is gone", () => {
  eq(Model.hostRows(["media", "box"], ["box", "old"], "box"), [
    { name: "", label: "This machine", on: true, gone: false, shown: false },
    { name: "box", label: "box", on: true, gone: false, shown: true },
    { name: "media", label: "media", on: false, gone: false, shown: false },
    { name: "old", label: "old", on: true, gone: true, shown: false }])
  eq(Model.hostRows([], [], ""), [{ name: "", label: "This machine", on: true, gone: false, shown: true }])
  const many = Array.from({ length: 300 }, (_, i) => "h" + i)
  // One turned on is always there to turn off, whatever the limit.
  const rows = Model.hostRows(many, ["h299", "zz"], "")
  eq(rows.length, 201)
  ok(rows.some(r => r.name === "h299") && rows.some(r => r.name === "zz"))
})
