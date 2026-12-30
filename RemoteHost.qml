import QtQuick
import Quickshell
import Quickshell.Io
import "Model.js" as Model

// One look at another host, over ssh, reading only. MicrovmState makes a new
// one each time a host is picked, with a socket name of its own, so an answer
// for an earlier pick has nowhere to arrive. leave() closes the connection and
// then destroys the object.
Scope {
  id: root

  required property string host
  required property string socket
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
  property var failing: ({})

  readonly property bool loaded: vms !== null && units !== null && apps !== null
  readonly property var features: Model.remoteState(root.help, root.pending)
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
    if (root.phase !== "ready" || root.leaving) return
    root.ask(listRead)
    root.ask(unitsRead)
    // The queue is read after the lines and shown with them, so a line is never
    // paired with an older answer about it.
    if (!pendingRead.running) root.ask(appsRead)
  }

  function ask(proc) {
    if (proc.running) return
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
    else if (read === "apps") { root.nextApps = r.value; root.ask(pendingRead) }
    else { root.apps = root.nextApps; root.pending = r.value }
  }

  // The close must follow the login's end: sooner, it finds no socket and the
  // connection stays behind.
  function leave() {
    if (root.leaving) return
    root.leaving = true
    var all = [listRead, unitsRead, appsRead, pendingRead]
    for (var i = 0; i < all.length; i++) all[i].running = false
    if (connector.running) connector.running = false
    else root.closeConnection()
  }

  function closeConnection() {
    closer.command = Model.remoteCloseArgv(root.host, root.socket)
    closer.running = true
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

  Process {
    id: closer
    onExited: root.destroy()
  }
}
