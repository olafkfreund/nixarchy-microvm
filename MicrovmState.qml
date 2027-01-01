pragma Singleton

import QtQuick
import Quickshell
import Quickshell.Io
import "Model.js" as Model

// Everything the plugin knows about the two kinds of VM, and every way it
// talks to the machine. Nothing here draws.
//
// One instance for the bar and the menu (qmldir makes this a singleton), so
// that "one mutation at a time" holds across both surfaces and a log started
// in one is there to watch in the other.
Singleton {
  id: root

  // {refreshIntervalSec, showStopped, hideWhenEmpty, aiAssist}. Whichever
  // surface opened last writes it; both read the same bar entry, so they agree.
  property var settings: ({})

  readonly property int refreshIntervalSec: Math.max(5, Number(settings.refreshIntervalSec || 30))
  // z and n, for both surfaces, until the shell restarts. null: the setting decides.
  property var stoppedChoice: null
  property bool sortByName: false
  readonly property bool showStopped: stoppedChoice === null ? settings.showStopped !== false : stoppedChoice === true
  readonly property bool aiAssist: settings.aiAssist !== false
  readonly property bool notify: settings.notify !== false

  readonly property string home: Quickshell.env("HOME") || ""
  readonly property string configHome: Quickshell.env("XDG_CONFIG_HOME") || (home + "/.config")
  readonly property string stateHome: Quickshell.env("XDG_STATE_HOME") || (home + "/.local/state")
  readonly property string runtimeDir: Quickshell.env("XDG_RUNTIME_DIR") || "/tmp"
  readonly property string vmStateDir: stateHome + "/nixarchy/microvm"
  readonly property string schemaPath: Qt.resolvedUrl("schema.json").toString().replace(/^file:\/\//, "")

  // A token to prove from outside that every surface holds this one instance.
  readonly property string instanceId: Math.random().toString(36).substring(2, 10)

  // ------------------------------------------------------------ interest
  //
  // Surfaces say when they need data. A bar keeps the slow poll alive for its
  // glyph; an open view polls fast. Nothing polls when neither holds on.

  property int bars: 0
  property int views: 0
  property int statsHolders: 0
  readonly property bool background: bars > 0
  readonly property bool active: views > 0
  // Readings are taken only while a surface is open in the overview.
  readonly property bool wantStats: active && statsHolders > 0

  onWantStatsChanged: {
    statsGen += 1
    if (wantStats) readStats()
    else { stats = {}; history = {}; base = {}; meminfo = null }
  }

  function acquire(kind) {
    if (kind === "bar") bars += 1
    else if (kind === "stats") statsHolders += 1
    else views += 1
  }

  function release(kind) {
    if (kind === "bar") bars = Math.max(0, bars - 1)
    else if (kind === "stats") statsHolders = Math.max(0, statsHolders - 1)
    else views = Math.max(0, views - 1)
  }

  // ------------------------------------------------------------ readings

  property var stats: ({})
  property var history: ({})
  property var base: ({})
  property var meminfo: null
  property int statsReads: 0
  property var presets: []
  property var presetErrors: []
  property int presetMore: 0
  property int presetReads: 0

  function runningUnits(system) {
    var out = []
    for (var i = 0; i < allRows.length; i++) {
      var r = allRows[i]
      if (r.runtime !== "running" || (r.kind === "permanent") !== system) continue
      var u = Model.unitFor(r)
      if (u) out.push(u)
    }
    return out
  }

  // Bumped whenever the overview opens or closes; a read started under an
  // older generation is dropped when it ends (#53 review: close, reopen, late read).
  property int statsGen: 0

  function readStats() {
    if (!wantStats) return
    var sides = [[false, statsUserProcess, "user"], [true, statsSystemProcess, "system"]]
    for (var i = 0; i < sides.length; i++) {
      var units = runningUnits(sides[i][0])
      if (units.length === 0) {
        // Nothing runs on this side: clear it now, so a VM that starts again
        // never shows the previous run's numbers (#53 review).
        var r = Model.commitStats({ stats: stats, history: history, base: base }, sides[i][2], {}, [], Date.now())
        stats = r.stats; history = r.history; base = r.base
        continue
      }
      var argv = Model.statsArgv(units, sides[i][0])
      if (argv && !sides[i][1].running) { sides[i][1].gen = statsGen; sides[i][1].command = argv; sides[i][1].running = true }
    }
    meminfoFile.reload()
    statsReads += 1
  }

  function commitSide(side, out, code, gen) {
    // A read that ends after the overview closed, or that started before a
    // close and reopen, must not refill what closing cleared.
    if (!wantStats || gen !== statsGen) return
    var r = Model.commitStats({ stats: stats, history: history, base: base }, side,
      code === 0 ? Model.parseUnitStats(out, Date.now()) : null,
      runningUnits(side === "system"), Date.now())
    stats = r.stats; history = r.history; base = r.base
  }

  // ------------------------------------------------------------ features
  //
  // Detected, never assumed. Probed once per open (and once for the bar).

  // Every action waits for both probes; one verdict says what to update.
  property bool helpDone: false
  property bool optDone: false
  property bool pkgDone: false
  property string helpText: ""
  property bool forwardingHelpOk: false
  property string optReply: ""
  property bool listTooOld: false
  // nixarchy.pkg's adapter, or "" when that plugin is not installed.
  property string pkgScript: ""
  readonly property bool upstreamReady: helpDone && pkgDone && (optDone || !pkgScript)
  readonly property string upstreamError: listTooOld
    ? Model.upstreamVerdict("", "", false)   // the nixarchy#762 message: list --json came with it
    : (upstreamReady ? Model.upstreamVerdict(helpText, optReply, !!pkgScript) : "")
  // services.nix has the microvm row (null until read), or
  // nixarchy-service-enable adds a missing one itself (nixarchy#843). #6.
  property var servicesRow: null
  property bool serviceHeals: false
  // The default agent this plugin can call ("claude"), or "".
  property string agent: ""
  property string agentId: ""
  property var templates: []
  property var sshKeys: []

  readonly property var helpFeatures: Model.upstreamFeatures(root.helpText)
  // The console's gate: a port nobody can call applied is not offered.
  readonly property bool pendingUnsure: Model.pendingUnsure({ pkgScript: root.pkgScript, pending: root.pending, stale: root.pendingStale, sync: root.pendingSync })
  readonly property var featureState: ({
    mutating: root.mutating,
    upstreamOk: root.upstreamReady && root.upstreamError === "",
    upstreamError: root.upstreamError,
    pkgScript: root.pkgScript,
    agent: root.agent,
    aiAssist: root.aiAssist,
    schemaLoaded: root.schemaText !== "",
    serviceQueued: root.pending.service === true,
    pendingUnsure: root.pendingUnsure,
    shares: root.helpFeatures.shares,
    secrets: root.helpFeatures.secrets,
    forwarding: root.forwardingHelpOk ? root.helpFeatures.forwarding : [],
    // Not gated on the last probe: a failed one must not drop the off flags.
    noForwarding: root.helpFeatures.noForwarding || [],
    stopAgents: root.forwardingHelpOk && root.helpFeatures.stopAgents === true,
    forceStop: root.forwardingHelpOk && root.helpFeatures.forceStop === true,
    servicesRow: root.serviceHeals ? true : root.servicesRow
  })

  // When the last probe ran. Every spawn is guarded: assigning .command to a
  // Process that is still running has its command silently dropped.
  property double probedAt: 0

  function probe() {
    root.probedAt = Date.now()
    if (!templatesProcess.running) { templatesProcess.command = Model.templatesArgv(); templatesProcess.running = true }
    if (!helpProcess.running) { helpProcess.command = Model.helpArgv(); helpProcess.running = true }
    if (!agentProbe.running) { agentProbe.command = Model.defaultAgentArgv(); agentProbe.running = true }
    var keys = Model.sshKeysArgv(root.home)
    if (keys && !keysProcess.running) { keysProcess.command = keys; keysProcess.running = true }
    pkgFile.reload()
    if (!serviceHelpProbe.running) { serviceHelpProbe.command = Model.serviceHelpArgv(); serviceHelpProbe.running = true }
  }

  // ---------------------------------------------------------------- data

  property var vms: []
  property var units: []
  property bool unitsRead: false   // until then, no unit listed says nothing
  property var machines: []
  property var pending: Model.emptyPending()
  property bool pendingSync: false
  property int appsGen: 0
  property int pendingGen: 0
  property string appsText: ""

  readonly property var allRows: Model.rowsFor(
    Model.disposableRows(root.vms).concat(Model.permanentRows(root.units, root.machines, root.pending, root.pendingUnsure || !root.unitsRead)), root.home, root.sortByName)
  readonly property var rows: Model.shownRows(root.allRows, root.showStopped)
  readonly property var counts: Model.counts(root.allRows)

  property bool reachable: true
  property bool loading: false
  property bool everLoaded: false
  // A poll that failed after a good one keeps its rows and says so.
  property bool listOk: false
  property int listGen: 0
  property int listReadGen: 0
  property bool lastListOk: false
  property bool vmsStale: false
  property string listError: ""
  property string lastError: ""
  // How many list queries have run: the `status` hook reports it, so "does it
  // poll while closed" can be measured from outside rather than assumed.
  property int polls: 0

  // ------------------------------------------------------------ the lock

  property string pendingKey: ""
  property string pendingVerb: ""
  // The command currently owed an exit, so a failure can name it. Set at every
  // launch rather than read from queue[0], which holds the remainder after the
  // slice and so names the culprit's successor.
  property string pendingCommand: ""
  // Offered only once a hold owned by a running Process has looked stuck for a
  // minute. Never set for streamProcess: a build the user can watch in the log
  // is not stuck, it is slow.
  property bool escapable: false
  // A read that failed and kept its last value, rather than pretending the
  // world changed.
  property bool unitsStale: false
  property bool pendingStale: false
  property bool helpStale: false
  readonly property var staleKeys: Model.staleList({ vms: root.vmsStale, units: root.unitsStale, pending: root.pendingStale, help: root.helpStale })
  // Follow-up commands of a multi-step action (create permanent = enable the
  // service, then write the line).
  property var queue: []
  property var next: null
  property bool abandoning: false
  // Goes up when an operation starts or is given up on, so a callback left over
  // from an older one knows it is not wanted.
  property int opSeq: 0
  // The host a change runs on, which may no longer be on screen; null here.
  // Its commands run in that object; only the lock and the texts are shared.
  property var opRemote: null
  property bool opLogs: false
  property string streamHost: ""
  readonly property string opHost: opRemote ? opRemote.host : ""
  readonly property bool canGiveUp: opRemote ? opRemote.escapable : escapable && !streaming
  readonly property bool mutating: opRemote !== null || actionProcess.running || streamProcess.running || queue.length > 0 || next !== null

  // --------------------------------------------------------------- stream

  property var log: []
  property string streamTitle: ""
  property int streamExit: -1
  readonly property bool streaming: streamProcess.running || (opRemote !== null && opLogs)

  // ---------------------------------------------------------------- agent

  readonly property bool thinking: agentProcess.running
  property string reasoning: ""
  property var agentForm: null
  property string agentError: ""

  // -------------------------------------------------------------- refresh

  // -------------------------------------------------------------- hosts
  //
  // One host at a time, and only while a surface is open, or until a change
  // running there ends. "" is this machine. Everything above and below keeps its
  // local meaning: the bar icon and notifications never see a remote VM. The
  // lock is shared by all machines. The views read these.

  property var remote: null
  readonly property string remoteHost: remote ? remote.host : ""
  // What is on screen, as a value a question or a form can keep.
  readonly property var target: ({ host: remoteHost, pick: remote ? remote.pick : 0 })
  readonly property var viewAllRows: remote ? remote.allRows : allRows
  readonly property var viewRows: remote ? Model.shownRows(remote.allRows, root.showStopped) : rows
  readonly property var viewCounts: remote ? Model.counts(remote.allRows) : counts
  readonly property var viewFeatures: remote ? remote.features : featureState
  // For the texts that say what is wrong; null on this machine.
  readonly property var remoteView: remote
    ? ({ host: remote.host, phase: remote.phase, problem: remote.problem || remote.features.upstreamError, loaded: remote.loaded }) : null

  property var sshNames: null    // null until the pane has read them
  property int sshSkipped: 0
  property int sshReads: 0
  property var hostsOn: []
  // Why the file may not be written; "" once it is read whole, or not there yet.
  property string hostsBlocked: "~/.config/nixarchy/microvm/hosts is not read yet"
  property var hostsNext: null   // being saved
  property string hostsProblem: ""
  property int picks: 0
  property int remoteReadsBefore: 0

  readonly property var hostRows: Model.hostRows(root.sshNames || [], root.hostsOn, root.remoteHost)

  function readHosts() {
    root.hostsProblem = ""
    hostsFile.reload()
    var argv = Model.sshConfigArgv(root.home)
    if (!argv || sshConfigProcess.running || sshIncludeProcess.running || sshFilesProcess.running) return
    root.sshReads += 1
    sshConfigProcess.command = argv
    sshConfigProcess.running = true
  }

  // find exits 1 for a file that is missing or not readable, and what it printed
  // is whole. More than that means it was cut off, perhaps inside a name.
  function sshCut(code) {
    if (code <= 1) return false
    root.hostsProblem = "~/.ssh/config could not be read in time; leave and press h to try again"
    return true
  }

  // Shows a host, or this machine for "". Picking the shown one again starts
  // over, which is how a failed login is retried. Returns why not, or "".
  function showHost(name) {
    var socket = ""
    if (name !== "") {
      var row = root.hostRows.filter(function(r) { return r.name === name })[0]
      if (!root.active || !row) return "not in ~/.ssh/config"
      if (!row.on) return "space turns it on first"
      if (row.gone) return "not in ~/.ssh/config; space turns it off"
      root.picks += 1
      if (root.opRemote && root.opRemote.host === name) {
        // A change still runs there: the same connection, not a second login.
        // A new pick all the same, so a question from before it was left is void.
        var held = root.opRemote
        var before = root.remote
        if (before === held) return ""
        held.pick = root.picks
        held.leaveDue = false
        root.remoteReadsBefore -= held.reads   // counted when it was left
        root.remote = held
        if (before) { root.remoteReadsBefore += before.reads; before.leave() }
        held.poll()
        return ""
      }
      socket = Model.remoteSocket(Quickshell.env("XDG_RUNTIME_DIR") || "", root.instanceId, root.picks)
      if (!socket) return "remote hosts need XDG_RUNTIME_DIR, a private folder for the connection"
    }
    var old = root.remote
    root.remote = name === "" ? null : remoteComponent.createObject(root, { host: name, socket: socket, pick: root.picks })
    if (old) { root.remoteReadsBefore += old.reads; old.leave() }
    return ""
  }

  function setHostOn(name, on) {
    if (!Model.isHostName(name)) return
    if (root.hostsNext !== null) { root.hostsProblem = "still saving the last change"; return }
    if (root.hostsBlocked) { root.hostsProblem = root.hostsBlocked; return }
    if (!on && root.opHost === name) { root.hostsProblem = "a change is running there; wait for it to finish"; return }
    var next = root.hostsOn.filter(function(n) { return n !== name })
    if (on) next.push(name)
    root.hostsProblem = ""
    root.hostsNext = next
    hostsFile.setText(Model.hostsFileText(next))
  }

  function takeHosts(on) {
    root.hostsOn = on
    if (root.remoteHost !== "" && on.indexOf(root.remoteHost) === -1) root.showHost("")
  }

  // What changes something acts on this machine only, whatever is on screen.
  function localOnly() {
    if (root.remoteHost === "") return true
    root.lastError = "Not on a remote host yet; h in the list switches back to this machine"
    return false
  }

  Component {
    id: remoteComponent
    RemoteHost {
      id: visit
      byName: root.sortByName
      mutating: root.mutating
      onSaid: function(line) { if (root.opRemote === visit && root.opLogs) root.appendLog(line) }
      onEnded: function(change, result) { root.remoteEnded(visit, change, result) }
    }
  }

  // A change on the host a question or a form was opened for. subject: the row
  // as it was then, or the form. Nothing is sent, here or there, when another
  // machine is on screen by now or the VM is not as it was.
  function changeRemote(target, verb, subject) {
    var r = root.remote
    if (!r || !subject || !Model.sameTarget(target, root.target)) {
      root.lastError = "Nothing was sent: another machine is on screen now"
      return false
    }
    if (root.mutating) { root.lastError = root.busyText(); return false }
    if (verb === "create") {
      if (!r.live) { root.lastError = Model.hiddenReason(null, r.features, "create"); return false }
      var wrong = Model.validateForm(subject, r.allRows, r.templates, root.home, "", r.features).errors
      if (Object.keys(wrong).length) { root.lastError = wrong[Object.keys(wrong)[0]]; return false }
    } else {
      var row = Model.rowByKey(r.allRows, subject.key)
      if (!Model.sameVm(subject, row)) { root.lastError = subject.name + " on " + r.host + " has changed; look again"; return false }
      if (!Model.actionFor(row, r.features, verb)) { root.lastError = Model.hiddenReason(row, r.features, verb); return false }
    }
    var steps = Model.remoteSteps(r.host, r.socket, verb, subject, { templates: r.templates, vms: r.vms, lanes: r.features.lanes })
    if (!steps) { root.lastError = "Nothing was sent: the name or the template cannot be used"; return false }
    var name = Model.trim(subject.name)
    root.lastError = ""
    root.heldOffer = null
    root.consoleAfter = null
    root.pendingVerb = Model.REMOTE_WORDS[verb]
    root.pendingKey = "disposable:" + name
    root.opLogs = steps[steps.length - 1].step === "run"
    if (root.opLogs) {
      root.streamTitle = root.pendingVerb + " " + name
      root.streamHost = r.host
      root.streamVm = ""
      root.streamExit = -1
      root.log = []
      root.pendingLines = []
    }
    root.opRemote = r
    if (r.begin({ verb: verb, name: name, steps: steps })) return true
    root.opRemote = null
    root.pendingVerb = ""
    root.pendingKey = ""
    return false
  }

  function remoteEnded(visit, change, result) {
    if (root.opRemote !== visit) return
    var word = Model.REMOTE_WORDS[change.verb]
    var logs = root.opLogs
    root.opRemote = null
    root.opLogs = false
    root.pendingVerb = ""
    root.pendingKey = ""
    root.clearBusyNotice()
    if (logs) {
      root.streamExit = result.ok ? 0 : (result.code || 1)
      root.appendLog("── exit " + root.streamExit + " · " + (result.ok ? "done" : "failed"))
      root.flushLog()
    }
    if (!result.ok)
      root.lastError = result.givenUp ? Model.gaveUpText(word, change.name, visit.host)
        : Model.remoteStepFailure({ verb: word, name: change.name, host: visit.host, code: result.code, reason: result.reason,
          command: "ssh", step: result.step, stderr: result.stderr }) + (logs ? " — o shows the log" : "")
    else if (change.verb === "startConsole")
      root.launchConsole(Model.remoteConsole({ kind: "disposable", name: change.name }, visit.host, root.sshKeys, root.home))
    if (root.active || root.background) root.refresh()
  }

  FileView {
    id: hostsFile
    path: Model.hostsFilePath(root.configHome)
    watchChanges: true
    printErrors: false
    onLoaded: {
      var file = Model.parseHostsFile(text())
      root.hostsBlocked = file.clean ? "" : "~/.config/nixarchy/microvm/hosts holds something other than host names, so it is not rewritten; edit it by hand"
      root.hostsProblem = root.hostsBlocked
      root.takeHosts(file.on)
    }
    // Only a file that is not there may be started; any other failure might
    // hide lines that a write would lose.
    onLoadFailed: function(error) {
      root.hostsBlocked = error === FileViewError.FileNotFound ? "" : "~/.config/nixarchy/microvm/hosts could not be read"
      root.hostsProblem = root.hostsBlocked
      root.takeHosts([])
    }
    onFileChanged: reload()
    onSaved: { var on = root.hostsNext; root.hostsNext = null; if (on) root.takeHosts(on) }
    onSaveFailed: { root.hostsNext = null; root.hostsProblem = "~/.config/nixarchy/microvm/hosts could not be written; nothing was changed" }
  }

  Process {
    id: sshConfigProcess
    stdout: StdioCollector { id: sshConfigOut; waitForEnd: true }
    onExited: function(code) {
      if (root.sshCut(code)) return
      var read = Model.parseSshFiles(sshConfigOut.text)
      sshFilesProcess.first = read
      var argv = Model.sshIncludeArgv(root.home, read.includes)
      if (!argv) { root.sshNames = read.names; root.sshSkipped = read.skipped; return }
      sshIncludeProcess.command = argv
      sshIncludeProcess.running = true
    }
  }

  Process {
    id: sshIncludeProcess
    stdout: StdioCollector { id: sshIncludeOut; waitForEnd: true }
    onExited: function(code) {
      if (root.sshCut(code)) return
      var first = sshFilesProcess.first
      var argv = Model.sshFilesArgv(sshIncludeOut.text)
      if (!argv) { root.sshNames = first.names; root.sshSkipped = first.skipped; return }
      sshFilesProcess.command = argv
      sshFilesProcess.running = true
    }
  }

  Process {
    id: sshFilesProcess
    property var first: null
    stdout: StdioCollector { id: sshFilesOut; waitForEnd: true }
    onExited: function(code) {
      if (root.sshCut(code)) return
      var more = Model.parseSshFiles(sshFilesOut.text)
      root.sshSkipped = first.skipped + more.skipped + Model.sshFilesSkipped(sshIncludeOut.text)
      root.sshNames = first.names.concat(more.names.filter(function(n) { return first.names.indexOf(n) === -1 }))
    }
  }

  function refreshList() {
    if (!listProcess.running) {
      root.loading = true
      root.polls += 1
      root.listGen += 1
      root.listReadGen = root.listGen
      listProcess.command = Model.listArgv()
      listProcess.running = true
    }
  }

  function refresh() {
    if (Model.probeStale(Date.now(), root.probedAt)) root.probe()
    root.refreshList()
    if (!unitsProcess.running) {
      unitsProcess.command = Model.unitsArgv()
      unitsProcess.running = true
    }
    root.readPending()
    if (root.remote) root.remote.poll()
  }

  // u: also starts over on a host that failed, or whose nixarchy was too old.
  function refreshNow() {
    if (root.remote && (root.remote.phase === "failed" || root.remote.features.upstreamError)) root.showHost(root.remoteHost)
    root.refresh()
    root.readPresets()
  }

  function readPresets() {
    if (presetNamesProcess.running || presetsProcess.running) return
    var argv = Model.presetNamesArgv(root.configHome)
    if (!argv) return
    root.presetReads += 1
    presetNamesProcess.command = argv
    presetNamesProcess.running = true
  }

  function readPending() {
    // Closed, the bar's slow poll asks only while something is queued, so the
    // dot clears after an apply.
    if (!root.active && !(root.background && Model.pendingDue(root.pending, root.pendingSync))) return
    if (!root.pkgScript || pendingProcess.running) return
    root.pendingGen = root.appsGen
    pendingProcess.command = Model.pendingArgv(root.pkgScript)
    pendingProcess.running = true
  }

  Timer {
    interval: root.refreshIntervalSec * 1000
    running: root.background || root.active
    repeat: true
    triggeredOnStart: true
    onTriggered: root.refresh()
  }

  Timer {
    interval: 3000
    running: root.active
    repeat: true
    onTriggered: root.refresh()
  }

  onActiveChanged: {
    if (active) { refresh(); readPresets() }   // a sync still due stays due while closed
    else showHost("")   // nothing is contacted while closed, and the next open starts here
  }
  onShowStoppedChanged: if (root.active || root.background) root.refresh()

  // -------------------------------------------------------------- actions

  // A "Busy: …" refusal is about the operation that held the lock; once that
  // ends, the notice is wrong, so every exit handler drops it.
  function clearBusyNotice() {
    if (root.lastError.indexOf("Busy: ") === 0) root.lastError = ""
  }

  function busyText() {
    if (root.streaming) return "Busy: " + root.streamTitle + Model.hostTail(root.streamHost, root.remoteHost) + " — press o to watch"
    return "Busy: " + root.pendingVerb + (root.pendingKey ? " " + Model.pendingName(root.pendingKey) : "") + Model.hostTail(root.opHost, root.remoteHost) + " — wait for it to finish"
  }

  function launch(proc, argv) {
    root.pendingCommand = Model.commandName(argv)
    if (root.next === null) {
      root.escapable = false
      escapeTimer.stop()
      if (proc === actionProcess) escapeTimer.restart()
    }
    proc.stdinEnabled = true
    proc.command = argv
    proc.running = true
    proc.write("n\n")
    proc.stdinEnabled = false
  }

  // Every mutation comes through here. Refuses, with a reason, while anything
  // else mutates; the argv is null when an input failed validation.
  function run(argvs, verb, key, nextStep) {
    if (!root.featureState.upstreamOk) { root.lastError = root.upstreamError || "checking nixarchy…"; return false }
    if (root.mutating) { root.lastError = root.busyText(); return false }
    if (!argvs || argvs.length === 0) return false
    for (var i = 0; i < argvs.length; i++) if (!argvs[i]) return false
    root.opSeq += 1
    root.heldOffer = null
    root.lastError = ""
    root.consoleAfter = null
    root.next = nextStep || null
    root.abandoning = false
    root.userAbandoned = false
    root.escapable = false
    root.pendingVerb = verb
    root.pendingKey = key || ""
    root.queue = argvs.slice(1)
    escapeTimer.restart()
    if (root.next && root.next.kind === "wait") deadlineTimer.restart()
    root.launch(actionProcess, argvs[0])
    return true
  }

  // Confirmations in both surfaces share one batch epoch.
  property int stopAgentsEpoch: 0

  function stopAgents(epoch) {
    if (!root.localOnly()) return false
    if (epoch !== root.stopAgentsEpoch || !Model.listActions(root.featureState).stopAgents) return false
    if (!run([Model.stopAgentsArgv()], "stopping agent VMs", "")) return false
    root.stopAgentsEpoch++
    return true
  }

  // A disposable VM whose stop failed, offered a forced stop: { name, epoch }.
  // Both surfaces ask the same question; the epoch makes only one answer count.
  property var forceOffer: null
  property int forceEpoch: 0
  // The same question, kept until the stop that hung has exited: a yes before
  // that is refused as busy, and the question comes straight back.
  property var heldOffer: null
  // X, on any path: a plain stop has no `next`, so `abandoning` stays false.
  property bool userAbandoned: false

  // Any mutation, run() or startStream(), makes the question out of date, and
  // so does a probe that no longer finds stop --force.
  onMutatingChanged: if (root.mutating) root.forceOffer = null
  readonly property bool forceSupported: root.featureState.forceStop === true
  onForceSupportedChanged: if (!root.forceSupported) root.forceOffer = null

  function offerForce(info) {
    var name = Model.forceStopOffer(info)
    if (!name) return
    root.forceEpoch++
    root.forceOffer = { name: name, epoch: root.forceEpoch }
  }

  function declineForce(epoch) {
    if (root.forceOffer && root.forceOffer.epoch === epoch) root.forceOffer = null
  }

  function forceStop(name, epoch) {
    if (!root.localOnly()) return false
    if (root.mutating) { root.lastError = root.busyText(); return false }
    var offer = root.forceOffer
    var row = Model.rowByKey(root.allRows, "disposable:" + name)
    // A cached row after a failed list read is not proof the VM still runs.
    if (!offer || offer.name !== name || offer.epoch !== epoch || !root.forceSupported ||
        root.vmsStale || !row || row.runtime !== "running") {
      root.declineForce(epoch)
      root.lastError = "that question is out of date"
      return false
    }
    return run([Model.forceStopVmArgv(name)], "force-stopping", "disposable:" + name)
  }

  // The row verbs. Each takes a row the list produced and asks actionsFor
  // whether the verb applies, so IPC and buttons obey the same table.
  function allowed(row, verb) {
    if (!root.localOnly()) return false
    var a = Model.actionFor(row, root.featureState, verb)
    if (!a) return false
    if (!a.enabled) { root.lastError = root.busyText(); return false }
    return true
  }

  // thenConsole: Enter on a stopped disposable VM, which opens its console
  // once run --detach exits 0. Bound to this stream; any other stream or
  // mutation replaces it.
  function start(row, thenConsole) {
    if (!allowed(row, "start")) return false
    if (row.kind === "permanent") return run([Model.unitArgv("start", row.name)], "starting", row.key)
    if (!startStream(Model.runDetachArgv(row.name, root.featureState.noForwarding), "run " + row.name, row.name)) return false
    if (thenConsole === true) root.consoleAfter = Model.startedConsoleTarget(row.name)
    return true
  }

  function startForwarding(row, selected) {
    if (!allowed(row, "startForwarding")) return false
    var argv = Model.runForwardingArgv(row.name, selected, root.featureState.forwarding, root.featureState.noForwarding)
    return argv ? startStream(argv, "run " + row.name, row.name) : false
  }

  property var consoleAfter: null

  function stop(row) {
    if (!allowed(row, "stop")) return false
    var argv = row.kind === "permanent" ? Model.unitArgv("stop", row.name) : Model.stopVmArgv(row.name)
    return run([argv], "stopping", row.key)
  }

  function restart(row) {
    if (!allowed(row, "restart")) return false
    if (row.kind === "permanent") return run([Model.unitArgv("restart", row.name)], "restarting", row.key)
    // Stop, wait for the list to say stopped, then run with the build log: one hold throughout.
    if (!run([Model.stopVmArgv(row.name)], "restarting", row.key,
        { kind: "wait", then: "stream", name: row.name, since: Date.now(), resent: false })) return false
    root.streamTitle = "restart " + row.name
    root.streamHost = ""
    root.streamVm = row.name
    root.log = ["$ nixarchy-vm stop " + row.name]
    root.pendingLines = []
    root.streamExit = -1
    return true
  }

  function remove(row) {
    if (!allowed(row, "remove")) return false
    if (row.kind === "disposable" && row.runtime === "running")
      return run([Model.stopVmArgv(row.name)], "deleting", row.key,
        { kind: "wait", then: "rm", name: row.name, since: Date.now(), resent: false })
    var argv = row.kind === "permanent" ? Model.optRemoveArgv(row.name) : Model.rmVmArgv(row.name)
    return run([argv], "deleting", row.key)
  }

  // A submitted form: create (one or two commands) or edit (one).
  property string submitOwner: ""
  signal permanentWritten(string name, string owner)

  function submit(form, owner) {
    if (!root.localOnly()) return false
    if (!root.featureState.upstreamOk) { root.lastError = root.upstreamError || "checking nixarchy…"; return false }
    var argvs = Model.submitArgvs(form, root.allRows, root.templates, root.home, root.vmStateDir, root.featureState)
    if (!argvs) { root.lastError = Model.permanentBlocked(form, root.featureState) || Model.editConflict(form, root.allRows) || "Nothing was written: the form or a needed feature is missing"; return false }
    var key = Model.rowKey(form.kind, form.name)
    var name = Model.startAfterCreate(form)
    if (!name) {
      if (!run(argvs, form.editing ? "editing" : "creating", key)) return false
      root.submitOwner = owner || ""   // step 8's Apply now asks only the submitting surface
      return true
    }
    if (!run(argvs, "creating", key, { kind: "stream", name: name })) return false
    root.submitOwner = owner || ""
    root.streamTitle = "create " + name
    root.streamHost = ""
    root.streamVm = name
    root.streamExit = -1
    root.log = ["$ create " + name]
    root.pendingLines = []
    return true
  }

  function beginStream(argv, title, keepLog, name) {
    root.consoleAfter = null
    root.lastError = ""
    root.streamTitle = title
    root.streamHost = ""
    root.streamVm = name || ""
    root.streamExit = -1
    root.log = keepLog ? Model.capLog(root.log, ["$ " + title]) : ["$ " + title]
    root.pendingLines = []
    root.launch(streamProcess, argv)
    return true
  }

  function startStream(argv, title, name) {
    if (root.mutating) { root.lastError = root.busyText(); return false }
    if (!argv) return false
    root.opSeq += 1
    return root.beginStream(argv, title, false, name)
  }

  // The end of a chained action, success or failure: everything run() set up.
  function finishAction() {
    waitTimer.stop()
    deadlineTimer.stop()
    root.pendingVerb = ""
    root.pendingKey = ""
    root.escapable = false
    escapeTimer.stop()
    if (root.active || root.background) root.refresh()
  }

  function advance(decision) {
    if (root.next === null) return
    var step = decision
    if (step.do === "stream") { deadlineTimer.stop(); waitTimer.stop(); root.beginStream(Model.runDetachArgv(step.name, root.featureState.noForwarding), "run " + step.name, true, step.name) }
    else if (step.do === "rm") { deadlineTimer.stop(); waitTimer.stop(); root.launch(actionProcess, Model.rmVmArgv(step.name)) }
    else if (step.do === "stop") root.launch(actionProcess, Model.stopVmArgv(step.name))
    else if (step.do === "wait") waitTimer.restart()
    else if (step.do === "fail") {
      var failedWait = root.next
      root.notifyEvent(Model.timeoutNotice(failedWait)); root.lastError = step.message; root.finishAction()
      if (step.timedOut) root.offerForce({ key: "disposable:" + failedWait.name, verb: "stopping", timedOut: true, forceStop: root.featureState.forceStop })
    }
    else if (step.do === "done") root.finishAction()
    root.next = step.next
  }

  function onListResult() {
    if (!root.next || root.next.kind !== "wait" || actionProcess.running) return
    root.advance(Model.continueAfter(root.next, {
      type: "tick", listOk: root.lastListOk, listGen: root.listReadGen,
      stopped: Model.isStopped(root.vms, root.next.name), listed: Model.isListed(root.vms, root.next.name), now: Date.now()
    }))
  }

  // A nix build emits thousands of lines. Appending each one reassigned a var
  // property and copied the whole capped array, so every line cost a full
  // LogView model invalidation. Buffer the raw lines and merge once per tick.
  property var pendingLines: []

  function appendLog(line) {
    root.pendingLines.push(line)
    Qt.callLater(root.flushLog)
  }

  // Qt.callLater defers past the current script execution, so a scheduled flush
  // can never run *between* two synchronous emissions from one C++ call.
  // Process::onFinished emits streamEnded (hence onRead, hence appendLog, hence
  // only a scheduled flush) and then exited, both inside itself -- so when
  // onExited runs, the tail line is still buffered and its direct flushLog()
  // drains the tail and the marker in order. The scheduled call fires later and
  // returns early.
  function flushLog() {
    if (root.pendingLines.length === 0) return
    root.log = Model.capLog(root.log, root.pendingLines)
    root.pendingLines = []
  }

  // A queue with nothing running is a hold no exit will ever release: the
  // command was launched and never started. Provably inert — there is no child
  // to collide with — so clearing it cannot produce two mutations at once. If
  // Quickshell does emit exited on a failed exec, this never arms for 5 s and
  // the timer is dead code.
  // The other half of the lock: a hold owned by a running Process. No timer
  // ever clears it — only the user, and only after the child is dead. abandon()
  // signals and returns; the existing onExited releases the lock when the kernel
  // says the process is gone, so a release can never race a live opt set.
  Timer { id: escapeTimer; interval: 60000; onTriggered: root.escapable = true }
  Timer { id: killTimer; interval: 3000; onTriggered: if (actionProcess.running) actionProcess.signal(9) }
  // Each tick asks for a fresh list, and also checks the clock on its own, so
  // the 30 s re-send and the limit never wait on a list read that hangs.
  Timer {
    id: waitTimer
    interval: 2000
    onTriggered: {
      root.refreshList()
      if (root.next && root.next.kind === "wait" && !actionProcess.running)
        root.advance(Model.continueAfter(root.next, { type: "tick", listOk: false, listGen: 0, stopped: false, now: Date.now() }))
    }
  }
  Timer {
    id: deadlineTimer
    interval: 90000
    onTriggered: {
      if (!root.next || root.next.kind !== "wait") return
      var waiting = root.next
      root.notifyEvent(Model.timeoutNotice(waiting))
      root.abandon()
      root.userAbandoned = false   // the timer gave up, not the user
      root.lastError = Model.waitTimeoutMessage(waiting)
      var offer = { key: "disposable:" + waiting.name, verb: "stopping", timedOut: true, forceStop: root.featureState.forceStop }
      if (actionProcess.running) root.heldOffer = offer
      else root.offerForce(offer)
    }
  }

  // Notifications only while no surface is open, and only when the setting is on.
  // Text is a VM name and a fixed phrase (Model.notifyArgv), never command output.
  property int notifyWaiting: 0
  property string streamVm: ""
  property var prevUnits: null

  function notifyEvent(event) {
    if (!event || root.active || !root.notify) return
    if (event.kind === "started" && root.notifyWaiting < 4) {
      var argv = Model.notifyArgv(event, true)
      if (!argv) return
      root.notifyWaiting += 1
      var proc = notifier.createObject(root, { command: argv })
      proc.name = event.name
      proc.running = true
      return
    }
    var plain = Model.notifyArgv(event, false)
    if (plain) Quickshell.execDetached(plain)
  }

  Component {
    id: notifier
    Process {
      id: waiter
      property string name: ""
      property bool picked: false
      stdout: SplitParser { onRead: function(line) { if (line.trim() === "console") waiter.picked = true } }
      onExited: {
        if (picked) root.launchConsole(Model.startedConsoleTarget(name))
        root.notifyWaiting = Math.max(0, root.notifyWaiting - 1)
        destroy()
      }
    }
  }

  function abandon() {
    if (root.opRemote) { root.opRemote.giveUp(); return }
    if (!actionProcess.running && root.next === null && root.queue.length === 0) return
    root.opSeq += 1
    root.heldOffer = null
    root.userAbandoned = true
    root.abandoning = true
    root.queue = []   // or the exit of the command we stop starts the next one
    if (root.next !== null) {
      // Only before rm starts is it certain that nothing was deleted.
      var why = Model.abandonMessage(root.next, root.pendingVerb)
      waitTimer.stop()
      deadlineTimer.stop()
      root.next = null
      root.lastError = why
    } else root.lastError = "giving up on " + root.pendingVerb + " — asking it to stop"
    if (actionProcess.running) {
      actionProcess.signal(15)
      killTimer.restart()
    } else {
      root.pendingVerb = ""
      root.pendingKey = ""
      root.escapable = false
      escapeTimer.stop()
    }
  }

  Timer {
    id: queueWatchdog
    interval: 5000
    running: root.queue.length > 0 && !actionProcess.running && !streamProcess.running
    onTriggered: {
      root.queue = []
      root.lastError = Model.processFailure({
        verb: root.pendingVerb, key: Model.pendingName(root.pendingKey),
        command: root.pendingCommand, reason: "did not start"
      })
      root.pendingVerb = ""
      root.pendingKey = ""
    }
  }

  // ----------------------------------------------------------- side effects
  //
  // Terminals. None of these is tracked: the terminal owns the process.

  function detach(argv) {
    if (!argv) return false
    Quickshell.execDetached(argv)
    return true
  }

  // Secrets: a pointer or nothing goes through here, never a value.
  function importSecret(row, name, source, ref) {
    if (!allowed(row, "secrets")) return false
    if (source === "typed") return detach(Model.secretStdinArgv(row.name, name))
    return run([Model.secretImportArgv(row.name, name, source, ref)], "importing secret", row.key)
  }

  function clearSecrets(row) {
    return allowed(row, "secrets") && run([Model.secretClearArgv(row.name)], "clearing secrets", row.key)
  }

  // Enter on a running row: its console, one window per VM.
  // host: the one the row was taken from. When the other surface has switched
  // since, the key does nothing rather than reach a namesake.
  function console_(row, host) {
    if (host !== root.remoteHost) return false
    if (host) return root.launchConsole(Model.remoteConsoleTarget(row, root.remote.features, host, root.sshKeys, root.home))
    return root.launchConsole(Model.consoleTarget(row, root.featureState, root.sshKeys, root.home))
  }

  // One console per VM: focus the window whose class is the target's app id,
  // or launch it. Never locks, never polls. A request while a lookup runs, or
  // within 3 s of launching the same console, is dropped: the terminal may not
  // be listed by hyprctl yet, and a second launch would open a duplicate.
  property var consoleRequest: null
  property var consoleLaunching: ({})

  function launchConsole(target) {
    if (!target) return false
    if (clientsProcess.running || focusProcess.running) return true
    if ((root.consoleLaunching[target.appId] || 0) > Date.now()) return true
    root.consoleRequest = target
    clientsProcess.command = Model.clientsArgv()
    clientsProcess.running = true
    return true
  }

  function launchNow(target) {
    var marks = Object.assign({}, root.consoleLaunching)
    marks[target.appId] = Date.now() + 3000
    root.consoleLaunching = marks
    detach(target.launchArgv)
  }

  function logs(row, host) {
    if (host !== root.remoteHost) return false
    if (host) return !!Model.actionFor(row, root.remote.features, "logs") && detach(Model.remoteLogsArgv(row, host))
    return !!Model.actionFor(row, root.featureState, "logs") && detach(Model.logsArgv(row.name, row.kind))
  }

  function apply() {
    if (!root.localOnly()) return false
    if (!root.featureState.upstreamOk) { root.lastError = root.upstreamError || "checking nixarchy…"; return false }
    return detach(Model.applyTerminalArgv())
  }

  function copyName(name) { copy(Model.copyArgv(name)) }

  // What Enter would run, as text. Refused unless the row offers it.
  function copySsh(row) {
    if (root.localOnly() && Model.actionFor(row, root.featureState, "copySsh"))
      copy(Model.copyTextArgv(Model.sshCommandText(row.sshPort, row.sshKey, root.sshKeys, root.home)))
  }

  function copy(argv) {
    if (!argv || copyProcess.running) return
    copyProcess.command = argv
    copyProcess.running = true
  }

  // ---------------------------------------------------------------- agent

  property string schemaText: ""

  // Which surface's call this is: the bar and the menu share this singleton, so
  // without an owner a reply landed in whichever form was open.
  property string agentOwner: ""

  function agentBusyFor(owner) { return agentProcess.running && root.agentOwner !== owner }

  function askAgent(prompt, owner) {
    if (root.remoteHost !== "") return "remote"
    if (root.agentBusyFor(owner)) return "busy"
    root.agentOwner = owner
    // Every refusal says why. Returning a bare false left the user pressing i
    // and watching nothing happen, with no message anywhere.
    if (agentProcess.running) { root.agentError = "the agent is still thinking"; return false }
    if (!root.agent) { root.agentError = "no agent is configured"; return false }
    if (!root.schemaText) { root.agentError = "the plugin's schema.json could not be read, so assist is unavailable"; return false }
    if (!Model.isDescribe(prompt) || !Model.trim(prompt)) { root.agentError = "Describe the VM in one line of at most 500 characters"; return false }
    var argv = Model.agentArgv(root.agent, root.schemaText, Model.agentPrompt(prompt, root.templates))
    if (!argv) { root.agentError = "the agent could not be started"; return false }
    root.agentEnded = ""
    root.agentError = ""
    root.reasoning = ""
    root.agentForm = null
    agentProcess.workingDirectory = root.runtimeDir
    agentProcess.command = argv
    // Close claude's stdin at once, as launch() does: left open, claude waits
    // 3 s for input before it starts (#8).
    agentProcess.stdinEnabled = true
    agentProcess.running = true
    agentProcess.stdinEnabled = false
    agentTimer.restart()
    return true
  }

  // Why the call ended, as a flag rather than by matching on the message. The
  // string sentinel only covered cancellation, so a timeout's own message was
  // overwritten by the generic exit line that followed it.
  property string agentEnded: ""

  function cancelAgent(owner) {
    if (!agentProcess.running || root.agentOwner !== owner) return
    agentTimer.stop()
    root.agentEnded = "cancelled"
    agentProcess.running = false
    root.agentError = "cancelled"
  }

  // Ends a call and clears everything it produced. Called when the form is
  // left or a surface is dismissed — never from reset(), which must not touch
  // the stream or the log.
  function resetAgent(owner) {
    // Another surface's call, running or finished, is not this surface's to clear.
    if (root.agentOwner !== "" && root.agentOwner !== owner) return
    agentTimer.stop()
    if (agentProcess.running) {
      root.agentEnded = "closed"
      agentProcess.running = false
    }
    root.reasoning = ""
    root.agentForm = null
    root.agentError = ""
    root.agentOwner = ""
  }

  Timer {
    id: agentTimer
    interval: 90000
    onTriggered: {
      if (!agentProcess.running) return
      root.agentEnded = "timeout"
      agentProcess.running = false
      root.agentError = "the agent took too long (90 s)"
    }
  }

  function statusJson() {
    return JSON.stringify({
      instance: root.instanceId,
      bars: root.bars,
      views: root.views,
      polls: root.polls,
      mutating: root.mutating,
      pending: root.pendingVerb + (root.pendingKey ? " " + root.pendingKey : ""),
      streaming: root.streaming,
      stream: root.streamTitle,
      thinking: root.thinking,
      upstreamError: root.upstreamError,
      pkgScript: root.pkgScript,
      agent: root.agentId,
      agentSupported: root.agent !== "",
      schemaLoaded: root.schemaText !== "",
      stale: root.staleKeys,
      command: root.pendingCommand,
      pid: actionProcess.processId,
      agentError: root.agentError,
      templates: Model.templateNames(root.templates),
      rows: root.allRows.map(function(r) { return r.key + " " + r.runtime + " " + r.ownership + (r.pending ? " pending" : "") }),
      lastError: root.lastError,
      forceOffer: root.forceOffer,
      listError: root.listError,
      showStopped: root.showStopped,
      sortByName: root.sortByName,
      remoteShown: root.remote !== null,
      opRemote: root.opRemote !== null,
      held: root.opRemote !== null && root.opRemote !== root.remote,
      remotePhase: root.remote ? root.remote.phase : "",
      remoteReads: root.remoteReadsBefore + (root.remote ? root.remote.reads : 0),
      hostsOn: root.hostsOn.length,
      sshReads: root.sshReads,
      statsHolders: root.statsHolders,
      statsReads: root.statsReads,
      presetReads: root.presetReads,
      presets: root.presets.length,
      presetErrors: root.presetErrors.length
    })
  }

  // ------------------------------------------------------------ processes

  Process {
    id: listProcess
    stdout: StdioCollector { id: listOut; waitForEnd: true }
    stderr: StdioCollector { id: listErr; waitForEnd: true }

    onExited: function(code) {
      root.loading = false
      root.everLoaded = true
      root.lastListOk = code === 0 && !Model.isTooOldList(listOut.text)
      if (code !== 0) {
        if (!root.listOk && Model.trim(listErr.text) === "") {
          root.reachable = false
          root.vms = []
          root.vmsStale = false
          root.listError = ""
        } else {
          root.reachable = true
          root.vmsStale = root.listOk
          root.listError = Model.listFailure(listErr.text, code)
        }
        root.onListResult()
        root.readStats()
        return
      }
      root.listOk = true
      root.vmsStale = false
      root.listError = ""
      root.reachable = true
      root.listTooOld = !root.lastListOk
      root.vms = root.listTooOld ? [] : Model.parseVmList(listOut.text)
      // isStopped counts a VM that is gone as stopped too.
      if (root.forceOffer && !root.listTooOld && Model.isStopped(root.vms, root.forceOffer.name)) root.forceOffer = null
      root.onListResult()
      root.readStats()
    }
  }

  Process {
    id: unitsProcess
    stdout: StdioCollector { id: unitsOut; waitForEnd: true }
    // A transient systemctl failure used to flip every permanent VM to
    // not-running for one poll, with no message. Keep the last good read and
    // say it is stale instead.
    onExited: function(code) {
      if (code === 0) {
        var read = Model.parseUnits(unitsOut.text)
        var failed = Model.newlyFailed(root.prevUnits, read)
        root.prevUnits = read
        root.units = read
        root.unitsRead = true
        root.unitsStale = false
        for (var i = 0; i < failed.length; i++) root.notifyEvent({ kind: "unitFailed", name: failed[i] })
      }
      else root.unitsStale = true
    }
  }

  Process {
    id: statsUserProcess
    property int gen: 0
    stdout: StdioCollector { id: statsUserOut; waitForEnd: true }
    onExited: function(code) { root.commitSide("user", statsUserOut.text, code, gen) }
  }

  Process {
    id: statsSystemProcess
    property int gen: 0
    stdout: StdioCollector { id: statsSystemOut; waitForEnd: true }
    onExited: function(code) { root.commitSide("system", statsSystemOut.text, code, gen) }
  }

  FileView {
    id: meminfoFile
    path: root.wantStats ? "/proc/meminfo" : ""
    printErrors: false
    onLoaded: if (root.wantStats) root.meminfo = Model.parseMeminfo(text())
    onLoadFailed: root.meminfo = null
  }

  Process {
    id: pendingProcess
    stdout: StdioCollector { id: pendingOut; waitForEnd: true }
    onExited: function(code) {
      if (root.pendingGen !== root.appsGen) {
        Qt.callLater(root.readPending)
        return
      }
      var reply = code === 0 ? Model.parsePending(pendingOut.text) : null
      // Exit 0 can still say ok: false; either way the last value stays, as stale.
      root.pendingStale = !(reply && reply.ok)
      if (root.pendingStale) return   // a sync still due is retried by the next poll
      root.pending = reply
      root.pendingSync = false
    }
  }

  Process {
    id: templatesProcess
    stdout: StdioCollector { id: templatesOut; waitForEnd: true }
    onExited: function(code) { if (code === 0) root.templates = Model.parseTemplates(templatesOut.text) }
  }

  Process {
    id: helpProcess
    stdout: StdioCollector { id: helpOut; waitForEnd: true }
    stderr: StdioCollector { id: helpErr; waitForEnd: true }
    // Some tools print usage on stderr: read both.
    onExited: function(code) {
      var text = Model.trim(helpOut.text + "\n" + helpErr.text)
      if (text) { root.helpText = text; root.helpStale = false }
      else root.helpStale = true
      root.forwardingHelpOk = code === 0 && text !== ""
      root.helpDone = true
    }
  }

  Process {
    id: optProbe
    stdout: StdioCollector { id: optOut; waitForEnd: true }
    onExited: function(code) { root.optReply = optOut.text; root.optDone = true }
  }

  // Today --help is taken as a service id: it only greps and complains, on
  // stderr, and writes nothing.
  Process {
    id: serviceHelpProbe
    stdout: StdioCollector { id: serviceHelpOut; waitForEnd: true }
    stderr: StdioCollector { id: serviceHelpErr; waitForEnd: true }
    onExited: function(code) { root.serviceHeals = Model.serviceEnableHeals(serviceHelpOut.text + "\n" + serviceHelpErr.text) }
  }

  Process {
    id: agentProbe
    stdout: StdioCollector { id: agentOut; waitForEnd: true }
    onExited: function(code) {
      root.agentId = code === 0 ? Model.sanitize(agentOut.text, 32) : ""
      root.agent = Model.agentFor(root.agentId)
    }
  }

  Process {
    id: keysProcess
    stdout: StdioCollector { id: keysOut; waitForEnd: true }
    onExited: function(code) { root.sshKeys = Model.parseSshKeys(keysOut.text) }
  }

  // Two steps, names then bodies. 124 is timeout's: keep what is shown.
  Process {
    id: presetNamesProcess
    stdout: StdioCollector { id: presetNamesOut; waitForEnd: true }
    onExited: function(code) {
      if (code === 124) return
      var names = Model.parsePresetNames(presetNamesOut.text)
      var argv = Model.presetsArgv(root.configHome, names)
      if (!argv) { root.presets = []; root.presetErrors = []; root.presetMore = 0; return }
      presetsProcess.total = names.length
      presetsProcess.command = argv
      presetsProcess.running = true
    }
  }

  Process {
    id: presetsProcess
    property int total: 0
    stdout: StdioCollector { id: presetsOut; waitForEnd: true }
    onExited: function(code) {
      if (code === 124) return
      var r = Model.parsePresets(presetsOut.text, total)
      root.presets = r.presets
      root.presetErrors = r.errors
      root.presetMore = r.more
    }
  }

  // nixarchy.pkg's adapter is found by reading it: a plugin that is not
  // installed has no file there, and every feature that needs it hides.
  FileView {
    id: pkgFile
    path: Model.pkgScriptPath(root.configHome)
    printErrors: false
    onLoaded: {
      var changed = root.pkgScript !== path
      root.pkgScript = path
      root.pkgDone = true
      // A re-probe of the same path keeps the last verdict until the new one
      // lands, so actions do not flicker away every probe.
      if (changed) { root.optDone = false; root.optReply = "" }
      if (!optProbe.running) {
        optProbe.command = Model.optProbeArgv(path)
        optProbe.running = true
      }
    }
    onLoadFailed: {
      root.pkgScript = ""; root.optReply = ""; root.pkgDone = true
      root.pending = Model.emptyPending()   // its answer went with it
    }
  }

  // The permanent machines this plugin may edit, straight from the file
  // nixarchy.pkg writes. Watched, so a line written by that plugin, or by
  // hand, shows up without a poll.
  FileView {
    id: appsFile
    path: root.configHome + "/nixarchy/apps.nix"
    watchChanges: true
    printErrors: false
    onLoaded: {
      var contents = text()
      if (contents !== root.appsText) {
        root.appsText = contents
        root.appsGen += 1
        root.pendingSync = true
        root.readPending()
      }
      root.machines = Model.parseMachineLines(contents)
    }
    onLoadFailed: root.machines = []
    onFileChanged: reload()
  }

  // Watched like apps.nix, so pasting the row clears the warning at once.
  FileView {
    id: servicesFile
    path: root.configHome + "/nixarchy/services.nix"
    watchChanges: true
    printErrors: false
    onLoaded: root.servicesRow = Model.servicesHasMicrovm(text())
    onLoadFailed: root.servicesRow = false
    onFileChanged: reload()
  }

  FileView {
    id: schemaFile
    path: root.schemaPath
    printErrors: false
    onLoaded: root.schemaText = text()
    // Without this the schema silently stayed empty and askAgent refused for
    // ever, with the i key still on offer.
    onLoadFailed: root.schemaText = ""
  }

  Process {
    id: actionProcess
    stdout: StdioCollector { id: actionOut; waitForEnd: true }
    stderr: StdioCollector { id: actionErr; waitForEnd: true }

    onExited: function(code) {
      // nixarchy-pkg's writers exit 0 and say no in JSON instead.
      var refused = Model.writerError(actionOut.text)
      var failed = code !== 0 || refused !== ""
      if (root.next && root.next.kind === "stream") {
        root.log = Model.capLog(root.log, (actionOut.text + "\n" + actionErr.text).split("\n").filter(function(l) { return l !== "" }))
        // The stream never starts, so the log gets the create's own end line.
        if (failed) { root.streamExit = code || 1; root.log = Model.capLog(root.log, ["── exit " + (code || 1) + " · failed"]) }
      }
      if (root.next && root.next.kind === "wait" && !root.next.resending)
        root.next = Object.assign({}, root.next, { afterGen: root.listGen })
      var decision = Model.continueAfter(root.next, { type: "exit", ok: !failed, phase: root.next && root.next.resending ? "resend" : root.pendingCommand })
      if (decision.do === "fail" || decision.do === "done") { waitTimer.stop(); deadlineTimer.stop() }
      if (root.queue.length === 0 || failed) root.clearBusyNotice()
      if (failed && !root.abandoning && decision.do !== "wait") {
        var why = Model.isSecretVerb(root.pendingVerb) ? Model.secretFailure(root.pendingVerb, code) : Model.processFailure({
          verb: root.pendingVerb, key: Model.pendingName(root.pendingKey),
          command: root.pendingCommand, code: code,
          stdout: actionOut.text, stderr: actionErr.text, refused: refused
        })
        // The service row went through but the line did not: say both.
        if (root.pendingVerb === "creating" && root.queue.length === 0 && root.pendingKey.indexOf("permanent:") === 0)
          why = "service queued, machine not written: " + why + " (a service with no machines is inert)"
        root.lastError = why
        root.queue = []
        root.offerForce({ key: root.pendingKey, verb: root.pendingVerb, next: root.next,
          abandoned: root.userAbandoned || root.abandoning, timedOut: false, forceStop: root.featureState.forceStop })
      }
      if (decision.do === "fail") root.next = null
      if (root.next === null) {
        root.escapable = false
        escapeTimer.stop()
      }
      killTimer.stop()
      if (root.abandoning) {
        root.abandoning = false
        root.pendingVerb = ""
        root.pendingKey = ""
        var held = root.heldOffer
        root.heldOffer = null
        if (held) root.offerForce(held)
        if (root.active || root.background) root.refresh()
        return
      }
      if (root.next !== null && root.queue.length === 0 && decision.do !== "fail") {
        var currentStep = root.next
        Qt.callLater(function() { if (root.next === currentStep) root.advance(decision) })
        return
      }
      if (root.queue.length > 0) {
        // Started on the next tick, not from inside this process's own exit.
        // The queue is only consumed in the same synchronous step that starts
        // the next command, so `mutating` never drops between the two.
        var seq = root.opSeq
        Qt.callLater(function() {
          if (!Model.continuationDue(seq, root.opSeq, root.queue.length)) return
          // Launch before slicing, so the two holders of the lock overlap: a
          // late tick makes the plugin slow, never unsafe. Slicing first would
          // leave a window with an empty queue and no running Process.
          root.launch(actionProcess, root.queue[0])
          root.queue = root.queue.slice(1)
        })
        return
      }
      if (Model.offerApply(root.pendingVerb, root.pendingKey, failed))
        root.permanentWritten(Model.pendingName(root.pendingKey), root.submitOwner)
      root.next = null
      root.pendingVerb = ""
      root.pendingKey = ""
      if (root.active || root.background) root.refresh()
    }
  }

  Process {
    id: streamProcess
    // The tail of a build that died mid-line is not lost: Process::onFinished
    // calls streamEnded() on both parsers before it emits exited
    // (quickshell src/io/process.cpp:274-282), and SplitParser::streamEnded
    // emits any non-empty buffer (src/io/datastream.cpp:97-99). So the fragment
    // arrives here, and only then does onExited append the marker.
    stdout: SplitParser { onRead: function(line) { root.appendLog(line) } }
    stderr: SplitParser { onRead: function(line) { root.appendLog(line) } }

    onExited: function(code) {
      var after = root.consoleAfter
      root.consoleAfter = null
      if (root.streamVm !== "") root.notifyEvent(code === 0 ? { kind: "started", name: root.streamVm } : { kind: "startFailed", name: root.streamVm, code: code })
      if (code === 0 && after) root.launchConsole(after)
      root.clearBusyNotice()
      root.streamExit = code
      root.appendLog("── exit " + code + " · " + (code === 0 ? "done" : "failed"))
      root.flushLog()
      if (code !== 0) root.lastError = Model.processFailure({ verb: root.streamTitle, code: code }) + " — o shows the log"
      root.next = null
      root.pendingVerb = ""
      root.pendingKey = ""
      root.escapable = false
      escapeTimer.stop()
      if (root.active || root.background) root.refresh()
    }
  }

  Process {
    id: agentProcess
    stdout: StdioCollector { id: agentReplyOut; waitForEnd: true }
    stderr: StdioCollector { id: agentReplyErr; waitForEnd: true }

    onExited: function(code) {
      agentTimer.stop()
      if (root.agentEnded !== "") return
      var failure = Model.agentFailure(agentReplyOut.text, agentReplyErr.text, code)
      if (failure) {
        root.agentError = failure
        return
      }
      root.agentForm = Model.parseAgentReply(agentReplyOut.text)
    }
  }

  Process { id: copyProcess }

  Process {
    id: clientsProcess
    stdout: StdioCollector { id: clientsOut; waitForEnd: true }
    onExited: function(code) {
      var target = root.consoleRequest
      root.consoleRequest = null
      if (!target) return
      var address = code === 0 ? Model.consoleWindow(clientsOut.text, target.appId) : ""
      if (!address) { root.launchNow(target); return }
      focusProcess.target = target
      focusProcess.command = Model.focusWindowArgv(address)
      focusProcess.running = true
    }
  }

  // hyprctl dispatch says "ok" when the dispatcher ran; anything else (an
  // older Hyprland, a window gone since the lookup) launches instead.
  Process {
    id: focusProcess
    property var target: null
    stdout: StdioCollector { id: focusOut; waitForEnd: true }
    onExited: function(code) {
      var target = focusProcess.target
      focusProcess.target = null
      if (target && !Model.focusOk(code, focusOut.text)) root.launchNow(target)
    }
  }
}
