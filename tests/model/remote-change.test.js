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
  eq(Model.laneFlags("[--smart-card-agent] [--no-smart-card-agent]"), null)
  eq(Model.laneFlags("--ssh-agent --no-ssh-agent-socket"), null)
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
  for (const out of ["motd", "[invalid", "[]"]) { eq(read(0, out, null).value, null, out); eq(read(0, out, TEMPLATES).value, TEMPLATES, out) }
})

test("a failure names the VM and the host, and a lost connection claims nothing", () => {
  const fail = (more) => Model.remoteStepFailure(Object.assign({ verb: "deleting", name: "t1", host: "workshop" }, more))
  for (const code of [255, 124]) ok(/deleting t1 on workshop; .*not known/.test(fail({ code, stderr: "x" })), fail({ code }))
  const said = fail({ code: 1, stderr: "volume is busy" })
  ok(/t1/.test(said) && /workshop/.test(said) && /volume is busy/.test(said), said)
  ok(/exit 3/.test(fail({ code: 3 })), fail({ code: 3 }))
  ok(/no space left/.test(fail({ code: 1, step: "run", stderr: "building x\nerror: no space left" })))
  ok(!/building x/.test(fail({ code: 1, step: "run", stderr: "building x" })))
  eq(fail({ reason: "did not start", command: "ssh" }), "deleting t1 on workshop: ssh did not start")
})

const HELP = "nixarchy vm run --detach <name>\nnixarchy vm console <name>\nnixarchy vm set-template <name>\n--ssh-agent --gpg-agent --no-ssh-agent --no-gpg-agent"
const at = (now) => Model.remoteState(HELP, { ok: true }, Object.assign({ host: "workshop", live: true, linger: "yes" }, now))
const vm = (runtime, more) => Object.assign({ kind: "disposable", name: "t1", key: "disposable:t1", runtime, ownership: "disposable", template: "shell", owner: null }, more)
const RUN = vm("running"), OFF = vm("stopped")
const PERM = { kind: "permanent", name: "p1", key: "permanent:p1", runtime: "running", ownership: "managed", sshPort: "", sshKey: "" }
const verbs = (row, state) => Model.actionsFor(row, state).map((a) => a.verb)

test("a remote disposable row offers the five changes and nothing else new", () => {
  const all = { shares: true, secrets: true, forwarding: ["ssh"], pkgScript: "/x", forceStop: true, stopAgents: true }
  eq(verbs(RUN, Object.assign(at(), all)), ["console", "restart", "stop", "logs", "remove", "copy"])
  eq(verbs(OFF, Object.assign(at(), all)), ["startConsole", "start", "logs", "remove", "copy"])
  eq(verbs(PERM, Object.assign(at(), all)), ["logs", "copy"])
  eq(verbs(RUN, at({ live: false })), ["console", "logs", "copy"])
  ok(Model.actionsFor(OFF, at({ mutating: true })).filter((a) => ["start", "remove"].includes(a.verb)).every((a) => !a.enabled))
})

test("without lingering, or a sure answer about it, nothing is started and the key says why", () => {
  for (const [linger, want] of [["no", /enable-linger/], ["unknown", /could not check/], [undefined, /could not check/]]) {
    eq(verbs(OFF, at({ linger })), ["logs", "remove", "copy"])
    eq(verbs(RUN, at({ linger })), ["console", "stop", "logs", "remove", "copy"])
    for (const verb of ["start", "startConsole", "restart"]) {
      ok(want.test(Model.hiddenReason(RUN, at({ linger }), verb)))
      ok(/workshop/.test(Model.hiddenReason(RUN, at({ linger }), verb)))
    }
    eq(Model.hiddenReason(RUN, at({ linger }), "stop"), "")
  }
  const open = Model.remoteState(HELP.replace("--no-gpg-agent", ""), { ok: true }, { host: "workshop", live: true, linger: "yes" })
  eq(verbs(OFF, open), ["logs", "remove", "copy"])
  ok(/signing agents/.test(Model.hiddenReason(OFF, open, "start")))
  eq(Model.startBlocked({ upstreamOk: true }), "", "this machine")
})

test("on a remote host the list offers create, and no other list action", () => {
  const on = (state) => Object.entries(Model.listActions(Object.assign(state, { agent: "claude", pkgScript: "/x", serviceQueued: true, stopAgents: true }), { pending: 2 }, 3)).filter((e) => e[1]).map((e) => e[0])
  eq(on(at()), ["create"])
  eq(on(at({ live: false })), [])
})

test("a target of a host that was left is never this machine, nor its next pick", () => {
  const here = { host: "", pick: 0 }, first = { host: "workshop", pick: 1 }
  ok(Model.sameTarget(here, { host: "", pick: 0 }))
  ok(Model.sameTarget(first, { host: "workshop", pick: 1 }))
  for (const other of [here, { host: "workshop", pick: 2 }, { host: "attic", pick: 1 }, null, undefined]) ok(!Model.sameTarget(first, other))
  ok(!Model.sameTarget(null, null))
})

test("a VM that changed since the question must be asked about again", () => {
  ok(Model.sameVm(RUN, vm("running")))
  for (const now of [OFF, vm("running", { template: "k3s" }), vm("running", { owner: "a" }), null, undefined]) ok(!Model.sameVm(RUN, now))
})

test("every question names the VM and the host", () => {
  const text = (verb, row) => Model.remoteQuestion(verb, row, "workshop").message
  eq(text("stop", RUN), "Stop t1 on workshop?")
  eq(text("restart", RUN), "Restart t1 on workshop?")
  eq(text("remove", RUN), "Stop and delete t1 on workshop, with all its state there?")
  eq(text("remove", OFF), "Delete t1 on workshop, with all its state there?")
  eq(Model.remoteQuestion("start", OFF, "workshop"), null)
  eq(Model.remoteQuestion("stop", RUN, ""), null)
  eq([Model.hostTail("workshop", "workshop"), Model.hostTail("workshop", ""), Model.hostTail("", "workshop"), Model.hostTail("", "")],
    [" on workshop", " on workshop", " on this machine", ""])
})

test("the form for another host: name, template, start now", () => {
  const form = Object.assign(Model.remoteForm(at()), { name: "t9" })
  const check = (f, state, rows) => Model.validateForm(f, rows || [], TEMPLATES, "/home/u", "/s", state)
  eq(Model.visibleFields(form, Object.assign(at(), { shares: true, presets: 3, agent: "claude" })).map((f) => f.key), ["name", "template", "startNow"])
  eq(form.startNow, true)
  ok(check(form, at()).ok)
  ok(check(form, at(), [vm("stopped", { name: "t9", key: "disposable:t9" })]).errors.name)
  ok(check(Object.assign({}, form, { shares: "~/x:/x" }), at()).errors.name)
  ok(!check(Object.assign({}, form, { kind: "permanent" }), at()).ok)
  ok(!check(Object.assign({}, form, { editing: true }), at()).ok)
  eq(Model.remoteForm(at({ linger: "no" })).startNow, false)
  ok(/enable-linger/.test(check(form, at({ linger: "no" })).errors.startNow))
  ok(check(Object.assign({}, form, { startNow: false }), at({ linger: "no" })).ok)
})

test("a change is built whole before its first command, or not at all", () => {
  const data = { templates: TEMPLATES, vms: [{ name: "t1" }], lanes: NO_LANES }
  const steps = (verb, subject, d) => (Model.remoteSteps("workshop", SOCKET, verb, subject, Object.assign({}, data, d)) || []).map((s) => s.step)
  eq(steps("remove", RUN), ["stop", "rm"])
  eq(steps("restart", RUN), ["stop", "run"])
  eq(steps("restart", RUN, { lanes: null }), [], "no stop when the start would be refused")
  eq(steps("create", Object.assign(Model.remoteForm(at()), { name: "t9" })), ["create", "run"])
  eq(steps("create", Object.assign(Model.remoteForm(at()), { name: "t1" })), [])
  eq(steps("remove", RUN, { vms: [] }), [])
  eq(steps("edit", RUN), [])
  ok(/deleting t1.*still finish on workshop/.test(Model.gaveUpText("deleting", "t1", "workshop")))
  eq(Model.remoteConsole({ kind: "disposable", name: "t1" }, "workshop", [], "/home/u"),
    Model.remoteConsoleTarget(RUN, at(), "workshop", [], "/home/u"))
})
