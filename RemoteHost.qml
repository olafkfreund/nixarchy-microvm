import QtQuick
import Quickshell
import Quickshell.Io
import "Model.js" as Model

// One visit to another host, over ssh: its reads, and at most one change at a
// time. MicrovmState makes a new one each time a host is picked, with a socket
// name of its own, so an answer for an earlier pick has nowhere to arrive.
// leave() closes the connection and then destroys the object; while a change
// runs it waits for the end of it.
Scope {
  id: root

  required property string host
  required property string socket
  required property int pick
  property bool mutating: false   // anything, on any machine
  property bool byName: false

  // connecting: logging in. ready: polled. failed: nothing is tried again, so a
  // refused login or a security key is not asked every few seconds.
  property string phase: "connecting"
  property string problem: ""
  property bool leaving: false
  property int reads: 0

  // The last good answers; null until there is one.
  property var help: null
  property var vms: null
  property var units: null
  property var apps: null
  property var pending: null
  property var templates: null
  property string linger: "unknown"
  property var failing: ({})

  readonly property bool loaded: vms !== null && units !== null && apps !== null
  readonly property var features: Model.remoteState(root.help, root.pending,
    { host: root.host, live: root.live, linger: root.linger, mutating: root.mutating })
  // The last list read went well. An empty list counts, an older one does not.
  readonly property bool live: phase === "ready" && !leaving && vms !== null && failing.list === undefined
  readonly property var allRows: Model.remoteRows(
    { vms: root.vms, units: root.units, apps: root.apps, pending: root.pending }, root.byName)
  // Said only next to rows it is about; without rows the list says the problem.
  readonly property bool stale: allRows.length > 0 && (phase === "failed" || Object.keys(failing).length > 0)
  readonly property bool busy: phase === "connecting" || listRead.running

  Component.onCompleted: {
    connector.command = Model.remoteConnectArgv(root.host, root.socket)
    connector.running = true
  }

  // On the open surface's own refresh. Nothing before the login is through.
  function poll() {
    if (root.phase !== "ready" || root.leaving || root.leaveDue) return
    root.ask(listRead)
    root.ask(unitsRead)
    root.ask(lingerRead)
    if (root.templates === null) root.ask(templatesRead)
    // The queue is read after the lines and shown with them, so a line is never
    // paired with an older answer about it.
    if (!pendingRead.running) root.ask(appsRead)
  }

  function ask(proc) {
    if (proc.running || root.leaveDue) return   // left: only the change goes on
    var argv = Model.remoteReadArgv(root.host, root.socket, proc.read)
    if (!argv) return
    root.reads += 1
    proc.command = argv
    proc.running = true
  }

  property string nextApps: ""

  function answer(read, code, out, err) {
    if (root.leaving || root.phase === "failed") return
    var r = Model.remoteRead(read, code, out, err, root[read === "list" ? "vms" : read], root.host)
    if (r.lost) {
      root.phase = "failed"
      root.problem = r.problem
      return
    }
    var marks = Object.assign({}, root.failing)
    if (r.ok) delete marks[read]
    else marks[read] = r.problem
    root.failing = marks
    var first = Object.keys(marks)[0]
    root.problem = first ? marks[first] : ""
    if (read === "help") { root.help = r.value; root.phase = "ready"; root.poll() }
    else if (read === "list") root.vms = r.value
    else if (read === "units") root.units = r.value
    else if (read === "linger") root.linger = r.value
    else if (read === "templates") root.templates = r.value
    else if (read === "apps") { root.nextApps = r.value; root.ask(pendingRead) }
    else { root.apps = root.nextApps; root.pending = r.value }
  }

  // The close must follow the login's end: sooner, it finds no socket and the
  // connection stays behind.
  function leave() {
    if (root.leaving) return
    if (root.change !== null) { root.leaveDue = true; return }
    root.leaving = true
    var all = [listRead, unitsRead, appsRead, pendingRead, lingerRead, templatesRead]
    for (var i = 0; i < all.length; i++) all[i].running = false
    if (connector.running) connector.running = false
    else root.closeConnection()
  }

  function closeConnection() {
    closer.command = Model.remoteCloseArgv(root.host, root.socket)
    closer.running = true
  }

  // ------------------------------------------------------------- a change
  //
  // Ready commands, one after the other; the first that fails ends it. It ends
  // once: when a command has exited, or could not be started, and none is left.

  property var change: null       // { verb, name, steps: [{ step, argv }] }
  property int stepAt: 0
  property bool leaveDue: false
  property bool givenUp: false
  property bool escapable: false
  property var errors: []

  signal said(string line)
  // result: { ok, code, step, givenUp, reason, stderr }
  signal ended(var change, var result)

  function begin(change) {
    if (root.change !== null || !root.live || !change.steps.length) return false
    root.change = change
    root.stepAt = 0
    root.givenUp = false
    root.escapable = false
    escapeTimer.restart()
    root.runStep()
    return true
  }

  function runStep() {
    if (root.change === null) return
    if (root.givenUp) { root.endStep(1, ""); return }
    var step = root.change.steps[root.stepAt]
    root.errors = []
    root.said("$ nixarchy-vm " + step.step + " " + root.change.name)
    stepProcess.launched = true
    stepProcess.stdinEnabled = true
    stepProcess.command = step.argv
    stepProcess.running = true
    stepProcess.write("n\n")
    stepProcess.stdinEnabled = false
  }

  function endStep(code, reason) {
    if (code === 0 && !root.givenUp && root.stepAt + 1 < root.change.steps.length) {
      root.stepAt += 1
      Qt.callLater(root.runStep)   // not from inside the process's own exit
      return
    }
    var done = root.change
    var last = root.stepAt + 1 === done.steps.length
    escapeTimer.stop()
    killTimer.stop()
    root.escapable = false
    root.change = null
    root.ended(done, { ok: code === 0 && last, code: code, step: done.steps[root.stepAt].step,
      givenUp: root.givenUp, reason: reason, stderr: root.errors.join("\n") })
    if (root.leaveDue) { root.leaveDue = false; root.leave() }
  }

  // Ends the ssh here. What runs there may go on.
  function giveUp() {
    if (root.change === null || root.givenUp) return
    root.givenUp = true
    if (stepProcess.running) { stepProcess.signal(15); killTimer.restart() }
  }

  Timer { id: escapeTimer; interval: 60000; onTriggered: root.escapable = true }
  Timer { id: killTimer; interval: 3000; onTriggered: if (stepProcess.running) stepProcess.signal(9) }

  Process {
    id: stepProcess
    property bool launched: false
    stdout: SplitParser { onRead: function(line) { root.said(line) } }
    stderr: SplitParser { onRead: function(line) { root.errors = root.errors.concat([line]).slice(-40); root.said(line) } }
    onExited: function(code) { launched = false; root.endStep(code, "") }
    // A command that cannot be started never exits; running just falls again.
    onRunningChanged: if (!running) Qt.callLater(stepProcess.checkLaunch)
    function checkLaunch() {
      if (!launched || running) return
      launched = false
      root.endStep(1, "did not start")
    }
  }

  component Read: Process {
    id: proc
    required property string read
    stdout: StdioCollector { id: out; waitForEnd: true }
    stderr: StdioCollector { id: err; waitForEnd: true }
    onExited: function(code) { root.answer(proc.read, code, out.text, err.text) }
  }

  Read {
    id: connector
    read: "help"
    onRunningChanged: if (!running && root.leaving) root.closeConnection()
  }
  Read { id: listRead; read: "list" }
  Read { id: unitsRead; read: "units" }
  Read { id: appsRead; read: "apps" }
  Read { id: pendingRead; read: "pending" }
  Read { id: lingerRead; read: "linger" }
  Read { id: templatesRead; read: "templates" }

  Process {
    id: closer
    onExited: root.destroy()
  }
}
