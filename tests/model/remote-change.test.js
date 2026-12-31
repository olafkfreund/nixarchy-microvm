const { execFileSync } = require("child_process")
const { Model, test, eq, ok } = require("../harness")

const SOCKET = "/run/user/1000/nmv-abc-1"
const TEMPLATES = [{ name: "shell", label: "Shell", note: "", profile: false }]
const NO_LANES = ["--no-ssh-agent", "--no-gpg-agent"]
const values = (more) => Object.assign({ name: "t1", template: "shell", templates: TEMPLATES, vms: [{ name: "t1" }], lanes: NO_LANES }, more)
const step = (name, more) => Model.remoteStepArgv("workshop", SOCKET, name, values(more))
const far = (argv) => argv[argv.length - 1]

test("the four steps are exactly these commands", () => {
  eq(far(step("create", { vms: [] })), "'nixarchy-vm' 'create' 't1' '--template' 'shell'")
  eq(far(step("run")), "'nixarchy-vm' 'run' '--detach' '--no-ssh-agent' '--no-gpg-agent' 't1'")
  eq(far(step("stop")), "'nixarchy-vm' 'stop' 't1'")
  eq(far(step("rm")), "'nixarchy-vm' 'rm' 't1'")
})

test("a step uses the shared connection only, and only run has no limit", () => {
  for (const [name, limit] of [["create", "90"], ["stop", "200"], ["rm", "90"], ["run", null]]) {
    const argv = step(name, name === "create" ? { vms: [] } : {})
    eq(argv.slice(0, limit ? 3 : 1), limit ? ["timeout", limit, "ssh"] : ["ssh"])
    for (const o of ["ControlPath=" + SOCKET, "ControlMaster=no", "ProxyCommand=false", "BatchMode=yes", "ForwardAgent=no", "ServerAliveInterval=5"])
      ok(argv.indexOf(o) !== -1, name + " lacks " + o)
    eq(argv.slice(-3, -1), ["--", "workshop"])
    ok(!/--force|--share|'--(ssh|gpg)-agent|secret/.test(argv.join(" ")), argv.join(" "))
  }
})

test("no step for a bad name, a VM that is not listed, or an unknown step", () => {
  for (const name of ["-x", "a b", "a'b", "a\nb", "a;b", "$(x)", "", "é", null, 7])
    for (const s of ["create", "run", "stop", "rm"])
      eq(Model.remoteStepArgv("workshop", SOCKET, s, values({ name, vms: s === "create" ? [] : [{ name }] })), null)
  for (const s of ["run", "stop", "rm"]) eq(step(s, { vms: [{ name: "t2" }] }), null)
  for (const s of ["force", "secret", "set-template", "toString", "", undefined]) eq(step(s), null)
  eq(step("create"), null, "the name is taken there")
  eq(step("create", { vms: [], template: "nope" }), null)
  eq(step("stop", { vms: null }), null, "no list yet")
  eq(Model.remoteStepArgv("-oProxyCommand=x", SOCKET, "stop", values()), null)
  eq(Model.remoteStepArgv("workshop", "", "stop", values()), null)
})

test("create then start works for a name the list does not have", () => {
  ok(step("create", { vms: [] }))
  eq(step("run", { vms: [] }), null)
  ok(step("run", { vms: [], created: true }))
  eq(step("rm", { vms: [], created: true }), null)
})

test("a start is refused when a lane cannot be turned off", () => {
  eq(Model.laneFlags("run [--ssh-agent] [--gpg-agent] [--no-ssh-agent] [--no-gpg-agent] <name>"), NO_LANES)
  eq(Model.laneFlags("run --detach <name>\ncreate <name> [--owner agent-id]\nstop-agents"), [])
  eq(Model.laneFlags("[--ssh-agent] [--gpg-agent] [--no-ssh-agent]"), null)
  eq(Model.laneFlags("[--ssh-agent] [--no-ssh-agent] [--age-agent] [--no-age-agent]"), null)
  eq(step("run", { lanes: null }), null)
  ok(step("stop", { lanes: null }), "stopping forwards nothing")
})

test("a step arrives as the same arguments through sh and bash", () => {
  for (const shell of ["sh", "bash"])
    eq(execFileSync(shell, ["-c", "printf '%s\\n' " + far(step("run"))]).toString().trim().split("\n"),
      ["nixarchy-vm", "run", "--detach", "--no-ssh-agent", "--no-gpg-agent", "t1"])
})

test("lists that are not JS arrays, as QML hands them over, work the same", () => {
  const like = (list) => Object.assign({ length: list.length }, list)
  eq(step("run", { vms: like([{ name: "t1" }]), lanes: like(NO_LANES) }), step("run"))
  eq(step("create", { vms: like([]), templates: like(TEMPLATES) }), step("create", { vms: [] }))
  eq(step("stop", { vms: like([]) }), null)
})

test("chains: stop comes first only for a VM that runs", () => {
  eq(Model.remoteChain("start", {}), ["run"])
  eq(Model.remoteChain("startConsole", {}), ["run"])
  eq(Model.remoteChain("stop", {}), ["stop"])
  eq(Model.remoteChain("restart", {}), ["stop", "run"])
  eq(Model.remoteChain("remove", { runtime: "running" }), ["stop", "rm"])
  eq(Model.remoteChain("remove", { runtime: "stopped" }), ["rm"])
  eq(Model.remoteChain("create", { kind: "disposable", name: "t1", startNow: true }), ["create", "run"])
  eq(Model.remoteChain("create", { kind: "disposable", name: "t1", startNow: false }), ["create"])
  for (const verb of ["forceStop", "edit", "startForwarding", "secrets"]) eq(Model.remoteChain(verb, {}), null)
})

test("lingering: only a clear yes is a yes, and it never marks the list", () => {
  const read = (code, out) => Model.remoteRead("linger", code, out, "", null, "workshop")
  eq(read(0, "b true\n").value, "yes")
  eq(read(0, "b false\n").value, "no")
  for (const [code, out] of [[0, ""], [0, "true"], [1, "b true"], [127, ""]]) {
    eq(read(code, out).value, "unknown")
    ok(read(code, out).ok)
  }
  ok(read(255, "").lost)
})

test("templates: a failed read keeps the last ones", () => {
  const read = (code, out, last) => Model.remoteRead("templates", code, out, "", last, "workshop")
  eq(read(0, '[{"name":"shell","label":"Shell","note":""}]', null).value.map((t) => t.name), ["shell"])
  eq(read(1, "", TEMPLATES).value, TEMPLATES)
  eq(read(0, "motd", null).value, null)
})

test("a failure names the VM and the host, and a lost connection claims nothing", () => {
  const fail = (more) => Model.remoteStepFailure(Object.assign({ verb: "deleting", name: "t1", host: "workshop" }, more))
  for (const code of [255, 124]) ok(/deleting t1 on workshop; .*not known/.test(fail({ code, stderr: "x" })), fail({ code }))
  const said = fail({ code: 1, stderr: "volume is busy" })
  ok(/t1/.test(said) && /workshop/.test(said) && /volume is busy/.test(said), said)
  ok(/exit 3/.test(fail({ code: 3 })), fail({ code: 3 }))
  ok(/did not start/.test(fail({ reason: "did not start", command: "ssh" })))
})
