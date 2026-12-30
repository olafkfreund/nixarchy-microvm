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

// ---- step 2: commands and messages

const SOCK = "/run/user/1000/nmv-ab12cd34-3"
const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGtestkey"
const KEYS = [{ file: "id_lab.pub", key: KEY }]
const OK = { remote: true, upstreamOk: true, pendingUnsure: false }
const disposableRow = (name, runtime) => Object.assign(Model.disposableRows([{ name: name, template: "shell", running: runtime === "running" }])[0])
const permanentRow = (name, port) => Object.assign(disposableRow(name, "running"), { kind: "permanent", ownership: "managed", sshPort: port, sshKey: KEY, pending: false })
const after = argv => argv.slice(argv.indexOf("--") + 1)
const opts = argv => argv.reduce((o, a, i) => (a === "-o" ? o.concat([argv[i + 1]]) : o), [])

test("remoteLine arrives as the same arguments through sh and bash", () => {
  const awkward = ["printf", "<%s>", "microvm@*", "a b", "$HOME", "`id`", "$(id)", "x;y", "&", "|", "~", "#", "!", "\"", "{a,b}", "", "-n"]
  const all = [awkward].concat(Object.keys(Model.REMOTE_READS).map(k => ["printf", "<%s>"].concat(Model.REMOTE_READS[k])),
    [["printf", "<%s>"].concat(Model.journalArgv("vm-1", "permanent"))])
  for (const argv of all) {
    const line = Model.remoteLine(argv)
    ok(line, argv.join(" "))
    for (const shell of ["sh", "bash"]) {
      const r = cp.spawnSync(shell, ["-c", line], { encoding: "utf8" })
      eq(r.status, 0)
      eq(r.stdout, argv.slice(2).map(a => "<" + a + ">").join(""))
    }
  }
})

test("remoteLine refuses what it cannot quote, rather than repair it", () => {
  for (const bad of ["a'b", "a\\b", "a\nb", "a\u0000b", "a\u007fb", "ü", "\u202e", null, undefined, 3])
    eq(Model.remoteLine(["echo", bad]), null, String(bad))
  eq(Model.remoteLine([]), null)
  eq(Model.remoteLine(null), null)
})

test("every command carries the fixed options before the host, and nothing after it but the table", () => {
  const must = ["StrictHostKeyChecking=yes", "ForwardAgent=no", "ForwardX11=no", "ClearAllForwardings=yes", "RemoteCommand=none",
    "PermitLocalCommand=no", "SessionType=default", "ForkAfterAuthentication=no", "Tunnel=no", "LogLevel=INFO", "ConnectTimeout=5"]
  const built = { connect: Model.remoteConnectArgv("box", SOCK), close: Model.remoteCloseArgv("box", SOCK) }
  for (const read of ["list", "units", "apps", "pending"]) built[read] = Model.remoteReadArgv("box", SOCK, read)
  for (const k in built) {
    const argv = built[k]
    for (const o of must.concat(["BatchMode=yes", "RequestTTY=no", "ControlPath=" + SOCK])) ok(opts(argv).includes(o), k + " " + o)
    eq(argv[0], "timeout")
    eq(after(argv)[0], "box")
    // ssh keeps the first value it sees, so a repeated key would be a mistake.
    const keys = opts(argv).map(o => o.split("=")[0])
    eq(new Set(keys).size, keys.length)
  }
  eq(built.connect.slice(0, 2), ["timeout", "30"])
  ok(opts(built.connect).includes("ControlMaster=auto") && opts(built.connect).includes("ControlPersist=15"))
  eq(after(built.connect), ["box", "'nixarchy-vm' 'help'"])
  for (const read of ["list", "units", "apps", "pending"]) {
    eq(built[read].slice(0, 2), ["timeout", "15"])
    ok(opts(built[read]).includes("ProxyCommand=false") && opts(built[read]).includes("ControlMaster=no"), read)
  }
  eq(after(built.list), ["box", "'nixarchy-vm' 'list' '--json'"])
  eq(after(built.apps), ["box", "'cat' '.config/nixarchy/apps.nix'"])
  eq(after(built.close), ["box"])
  ok(built.close.join(" ").includes("-O exit"))
})

test("no command for a bad host, an unknown read or an unusable socket", () => {
  for (const host of ["", "-oProxyCommand=x", "a b", "a;b", null]) {
    eq(Model.remoteConnectArgv(host, SOCK), null)
    eq(Model.remoteReadArgv(host, SOCK, "list"), null)
    eq(Model.remoteCloseArgv(host, SOCK), null)
    eq(Model.remoteLogsArgv(disposableRow("a", "running"), host), null)
    eq(Model.remoteConsoleTarget(disposableRow("a", "running"), OK, host, [], "/home/u"), null)
  }
  for (const read of ["", "help2", "__proto__", "constructor", null]) eq(Model.remoteReadArgv("box", SOCK, read), null)
  eq(Model.remoteConnectArgv("box", ""), null)
  eq(Model.remoteSocket("/run/user/1000", "ab12cd34", 3), SOCK)
  for (const dir of ["", "run", "/run/%h", "/run/a b", "/run/$x", "/run/'", "/" + "x".repeat(80), null]) eq(Model.remoteSocket(dir, "ab12cd34", 3), "", String(dir))
  eq(Model.remoteArgv("box", ["rm"], { kind: "other", socket: SOCK }), null)
})

test("consoles and logs: a terminal of its own, named after the VM and the host", () => {
  const t = Model.remoteConsoleTarget(disposableRow("vm-1", "running"), OK, "box", KEYS, "/home/u")
  eq(t.appId, "org.omarchy.microvm-console-disposable-vm-1.box")
  eq(t.launchArgv.slice(0, 5), ["omarchy-launch-tui", "--app-id=" + t.appId, "--title=vm-1 on box", "ssh", "-t"])
  eq(after(t.launchArgv), ["box", "'nixarchy-vm' 'console' 'vm-1'"])
  const logs = Model.remoteLogsArgv(disposableRow("vm-1", "stopped"), "box")
  eq(after(logs), ["box", "'journalctl' '--user' '-u' 'nixarchy-vm-vm-1.service' '-n' '200' '-f'"])
  eq(after(Model.remoteLogsArgv(permanentRow("p", "22"), "box")), ["box", "'journalctl' '-u' 'microvm@p' '-n' '200' '-f'"])
  for (const argv of [t.launchArgv, logs]) for (const o of ["ControlPath=none", "ControlMaster=no", "BatchMode=no", "ForwardAgent=no", "StrictHostKeyChecking=yes"])
    ok(opts(argv).includes(o), o)
  eq(Model.remoteConsoleTarget(disposableRow("vm-1", "stopped"), OK, "box", [], "/home/u"), null)
})

test("a permanent console logs in from here, through the host", () => {
  const argv = Model.remoteConsoleTarget(permanentRow("web", "2222"), OK, "box", KEYS, "/home/u").launchArgv
  eq(after(argv), ["dev@localhost"])
  ok(argv.join(" ").includes("-p 2222 -i /home/u/.ssh/id_lab -o IdentitiesOnly=yes"))
  for (const o of ["HostKeyAlias=microvm-web.box", "StrictHostKeyChecking=ask", "ForwardAgent=no", "ControlPath=none", "BatchMode=no"]) ok(opts(argv).includes(o), o)
  const hop = opts(argv).find(o => o.startsWith("ProxyCommand=")).slice(13)
  for (const o of ["StrictHostKeyChecking=yes", "ForwardAgent=no", "ControlPath=none", "ControlMaster=no", "SessionType=default"]) ok(hop.includes("'" + o + "'"), o)
  ok(hop.endsWith("'-W' 'localhost:2222' '--' 'box'"), hop)
  ok(!hop.includes("%"))
  // Read by a shell too: it must come out as one ssh command.
  for (const shell of ["sh", "bash"]) {
    const words = cp.spawnSync(shell, ["-c", hop.replace(/^'ssh'/, "printf '%s\\n'")], { encoding: "utf8" }).stdout.trim().split("\n")
    eq(words.slice(-4), ["-W", "localhost:2222", "--", "box"])
  }
  for (const port of ["", "0", "99999", "22;id"]) eq(Model.remoteConsoleTarget(permanentRow("web", port), OK, "box", KEYS, "/home/u"), null, port)
  const id = (vm, host) => { const t = Model.remoteConsoleTarget(permanentRow(vm, "2222"), OK, host, [], "/home/u"); return [t.appId, opts(t.launchArgv).find(o => o.startsWith("HostKeyAlias"))] }
  ok(id("b-c", "a")[0] !== id("c", "a-b")[0] && id("b-c", "a")[1] !== id("c", "a-b")[1])
})

test("remoteProblem names the cause in ssh's recorded words", () => {
  const at = (code, err) => Model.remoteProblem(code, err, "box")
  const cases = [
    [255, "ssh: connect to host 127.0.0.1 port 42299: Connection refused\r\n", /cannot reach/i],
    [255, "ssh: connect to host 10.0.0.9 port 22: No route to host\r\n", /cannot reach/i],
    [255, "ssh: Could not resolve hostname no-such-host.invalid: Name or service not known\r\n", /cannot reach/i],
    [255, "Connection timed out during banner exchange\r\nConnection to UNKNOWN port 65535 timed out\r\n", /cannot reach/i],
    [124, "", /did not answer/i],
    [255, "u@127.0.0.1: Permission denied (publickey).\r\n", /refused the login.*ssh box/i],
    [255, "No ED25519 host key is known for [127.0.0.1]:42201 and you have requested strict checking.\r\nHost key verification failed.\r\n", /ssh box.*check its key/i],
    [255, "@@@@\n@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n@@@@\nHost key verification failed.\r\n", /key has changed/i],
    [127, "bash: line 1: nixarchy-vm: command not found\n", /nixarchy.*not installed/i],
    [255, "Banner text\nsome new \u001b[31mfailure\u0007\n\n", /^some new failure/]]
  for (const [code, err, want] of cases) { ok(want.test(at(code, err)), at(code, err)); ok(/u tries again$/.test(at(code, err))) }
  ok(at(255, "x".repeat(900)).length < 240)
  ok(at(1, "").length > 10)
})
