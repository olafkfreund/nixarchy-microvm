const { test, eq, Model } = require("../harness.js")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

const viewSource = fs.readFileSync(path.join(__dirname, "..", "..", "MicrovmView.qml"), "utf8")

function viewMethods(names, bindings) {
  const methods = names.map(name =>
    viewSource.match(new RegExp("^  function " + name + "\\([^\\n]*\\n[\\s\\S]*?^  }", "m"))[0])
  const context = vm.createContext({ Model, ...bindings })
  vm.runInContext(methods.join("\n"), context)
  return context
}

const RUN_USAGE = "  nixarchy vm run --detach [--ssh-agent] [--gpg-agent] <name>"
const HELP = `Usage:
  nixarchy vm create <name> [--template t]
${RUN_USAGE}
  nixarchy vm console <name>
  nixarchy vm set-template <name> <template>
`
const LIST = `[
  {"name":"active","template":"shell","running":true,"forwarding":["ssh","gpg"]},
  {"name":"stopped","template":"shell","running":false,"forwarding":[]},
  {"name":"old","template":"shell","running":true}
]`

test("global run usage grants only the exact forwarding options it advertises", () => {
  const lanes = help => Model.upstreamFeatures(help).forwarding
  eq(Model.helpArgv(), ["nixarchy-vm", "help"])
  eq(lanes(HELP), ["ssh", "gpg"])
  eq(lanes(HELP.replace("[--ssh-agent] [--gpg-agent]", "[--gpg-agent] [--ssh-agent]")), ["ssh", "gpg"])
  eq(lanes(HELP.replace(" [--ssh-agent]", "")), ["gpg"])
  eq(lanes(HELP.replace(" [--gpg-agent]", "")), ["ssh"])
  eq(lanes(RUN_USAGE.replace("--detach", "[--detach]") + "   Build and detach\r\n"), ["ssh", "gpg"])
  eq(lanes(RUN_USAGE.replace("--gpg-agent", "--gpg-agent=off")), ["ssh"])
  eq(lanes(HELP.replace(RUN_USAGE, "  nixarchy vm run [--detach] <name>")), [])
  for (const line of [
    "  nixarchy vm run --detach [--ssh-agent-extra] [--gpg-agent=false] <name>",
    "  nixarchy vm run --detach <name>   Example: [--ssh-agent] [--gpg-agent]",
    "  nixarchy vm run --detach <name>\n  nixarchy vm create [--ssh-agent] [--gpg-agent] <name>",
    "  Example: nixarchy vm run --detach [--ssh-agent] [--gpg-agent] <name>",
    "  nixarchy vm run --detach\n  [--ssh-agent] [--gpg-agent] <name>",
    "  nixarchy vm run-other --detach [--ssh-agent] [--gpg-agent] <name>"
  ]) eq(lanes(line), [], line)
})

test("malformed reported forwarding lanes never become active row indicators", () => {
  const vms = Model.parseVmList(LIST)
  eq(vms.map(vm => vm.forwarding), [["ssh", "gpg"], [], []])
  const read = (running, forwarding) => Model.parseVmList(JSON.stringify([{ name: "vm", running, forwarding }]))[0].forwarding
  eq(read(true, ["gpg", "ssh", "gpg", ["ssh"], null, "SSH", "--ssh-agent"]), ["ssh", "gpg"])
  for (const value of ["ssh", { 0: "gpg", length: 1 }, null, ["ssh ", true, 1, {}, ["gpg"]]]) {
    eq(read(true, value), [], JSON.stringify(value))
  }
  for (const running of [false, "true", 1, undefined]) eq(read(running, ["ssh", "gpg"]), [])

  const permanent = Model.permanentRows([{ name: "service", active: "active" }], [])
  const rows = Model.rowsFor(Model.disposableRows(vms).concat(permanent)).map(Model.rowRecord)
  eq(Model.rowByName(rows, "disposable", "active").forwardingText, "Forwarding: SSH, GPG")
  eq(Model.rowByName(rows, "disposable", "stopped").forwardingText, "")
  eq(Model.rowByName(rows, "disposable", "old").forwardingText, "")
  eq(Model.rowByName(rows, "permanent", "service").forwardingText, "")
})

test("forwarding argv requires distinct, supported selections and leaves ordinary argv plain", () => {
  const supported = Model.upstreamFeatures(HELP).forwarding
  eq(Model.runDetachArgv("vm", undefined), ["nixarchy-vm", "run", "--detach", "vm"])
  eq(Model.runForwardingArgv("vm", ["gpg", "ssh"], supported), ["nixarchy-vm", "run", "--detach", "--ssh-agent", "--gpg-agent", "vm"])
  eq(Model.runForwardingArgv("vm", ["gpg"], ["gpg"]), ["nixarchy-vm", "run", "--detach", "--gpg-agent", "vm"])
  const wrapped = { 0: "ssh", length: 1 }
  eq(Model.runForwardingArgv("vm", wrapped, wrapped), ["nixarchy-vm", "run", "--detach", "--ssh-agent", "vm"])
  for (const lanes of [[], null, "gpg", ["ssh", "ssh"], ["ssh", "unknown"], [["ssh"]], ["--ssh-agent"]]) {
    eq(Model.runForwardingArgv("vm", lanes, supported), null, JSON.stringify(lanes))
  }
  eq(Model.runForwardingArgv("vm", ["ssh", "gpg"], ["gpg"]), null)
  eq(Model.runForwardingArgv("vm", ["gpg"], []), null)
  eq(Model.runForwardingArgv("--detach", ["gpg"], supported), null)
  eq(Model.runForwardingArgv("vm\n", ["gpg"], supported), null)
})

test("only a stopped disposable with help-advertised support offers f", () => {
  const disposable = { kind: "disposable", runtime: "stopped", forwarding: ["ssh"] }
  const state = { upstreamOk: true, forwarding: ["gpg"] }
  eq(Model.verbForKey(disposable, state, "f"), "startForwarding")
  eq(Model.verbForKey(disposable, state, "s"), "start")
  eq(Model.verbForKey(disposable, state, "enter"), "startConsole")
  eq(Model.actionFor(disposable, state, "startForwarding").enabled, true)
  eq(Model.actionFor(disposable, { ...state, mutating: true }, "startForwarding").enabled, false)
  eq(Model.verbForKey({ ...disposable, runtime: "running" }, state, "f"), null)
  eq(Model.verbForKey({ ...disposable, runtime: "failed" }, state, "f"), null)
  eq(Model.verbForKey({ ...disposable, kind: "permanent" }, state, "f"), null)
  eq(Model.verbForKey(disposable, { ...state, upstreamOk: false }, "f"), null)
  eq(Model.verbForKey(disposable, { ...state, forwarding: [] }, "f"), null)
  eq(Model.verbForKey(disposable, { ...state, forwarding: ["unknown"] }, "f"), null)
  eq(Model.verbForKey(disposable, { upstreamOk: true }, "f"), null)
})

test("the forwarding view resets consent and rechecks the selected row before start", () => {
  const row = { key: "disposable:vm", kind: "disposable", runtime: "stopped", name: "vm" }
  const root = { opened: true, mode: "list", forwardingKey: "", features: { upstreamOk: true, forwarding: ["ssh", "gpg"] } }
  const sshLane = { visible: true, checked: true }
  const gpgLane = { visible: true, checked: true }
  const runs = []
  const state = {
    allRows: [row],
    featureState: root.features,
    resetAgent() {},
    localOnly() { return true },
    startForwarding(current, lanes) {
      const action = Model.actionFor(current, root.features, "startForwarding")
      const argv = action && action.enabled ? Model.runForwardingArgv(current.name, lanes, root.features.forwarding) : null
      if (argv) runs.push(argv)
      return !!argv
    }
  }
  const createForm = { start() {}, startEdit() {} }
  const context = viewMethods(["clearForwarding", "openForwarding", "submitForwarding", "setMode", "openForm", "openEdit"],
    { root, MicrovmState: state, sshLane, gpgLane, createForm, Qt: { callLater() {} } })

  context.openForwarding(row)
  eq([root.mode, sshLane.checked, gpgLane.checked], ["forwarding", false, false])
  context.submitForwarding()
  eq(runs, [])

  sshLane.checked = true
  root.confirmOpen = true
  context.submitForwarding()
  eq(runs, [])
  root.confirmOpen = false

  for (const open of [() => context.openForm("disposable", "name"), () => context.openEdit(row)]) {
    sshLane.checked = true
    gpgLane.checked = true
    open()
    eq([root.mode, root.forwardingKey, sshLane.checked, gpgLane.checked], ["form", "", false, false])
    context.openForwarding(row)
  }

  sshLane.checked = true
  root.opened = false
  context.submitForwarding()
  eq(runs, [])

  root.opened = true
  context.openForwarding(row)
  eq(sshLane.checked, false)
  sshLane.checked = true
  state.allRows = [{ ...row, runtime: "running" }]
  context.submitForwarding()
  eq(runs, [])

  state.allRows = [row]
  context.submitForwarding()
  eq(runs, [["nixarchy-vm", "run", "--detach", "--ssh-agent", "vm"]])
  eq(root.mode, "log")
})

test("forwarding keeps Tab within its controls and Enter acts only on a focused button", () => {
  const root = { mode: "forwarding", confirmOpen: false }
  const Qt = { Key_Tab: 1, Key_Backtab: 2, Key_Return: 3, Key_Enter: 4, Key_Escape: 5, ShiftModifier: 8 }
  let focused
  let starts = 0
  const control = (name, visible = true, enabled = true) => ({
    visible, enabled,
    get activeFocus() { return focused === name },
    forceActiveFocus() { focused = name }
  })
  const sshLane = control("ssh", false)
  const gpgLane = control("gpg")
  const forwardingStart = control("start", true, false)
  const context = viewMethods(["focusForMode", "focusForwarding", "handleForwardingKey"], {
    root, Qt, sshLane, gpgLane, forwardingStart, forwardingCancel: control("cancel"),
    keyCatcher: control("confirm"), filterField: {},
    submitForwarding() { starts++ },
    setMode(mode) { root.mode = mode }
  })
  const press = (key, modifiers = 0) => {
    const event = { key, modifiers, accepted: false }
    context.handleForwardingKey(event)
    eq(event.accepted, true)
  }

  eq(Model.focusTarget(root), "forwarding")
  context.focusForMode()
  eq(focused, "gpg")
  press(Qt.Key_Return)
  eq([root.mode, starts], ["forwarding", 0])
  press(Qt.Key_Tab)
  eq(focused, "cancel")
  press(Qt.Key_Tab)
  eq(focused, "gpg")
  press(Qt.Key_Tab, Qt.ShiftModifier)
  eq(focused, "cancel")
  forwardingStart.enabled = true
  press(Qt.Key_Backtab)
  eq(focused, "start")
  press(Qt.Key_Enter)
  eq(starts, 1)

  root.confirmOpen = true
  eq(Model.focusTarget(root), "confirm")
  context.focusForMode()
  eq(focused, "confirm")
  root.confirmOpen = false
  context.focusForMode()
  press(Qt.Key_Backtab)
  press(Qt.Key_Return)
  eq([root.mode, starts], ["list", 1])
})
