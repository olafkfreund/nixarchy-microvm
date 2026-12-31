import QtQuick
import QtQuick.Controls
import Quickshell
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "Model.js" as Model

// Everything you can press: the list, the filter, the questions, and the
// form, the review and the log once they are open. It draws the MicrovmState
// singleton, so the bar popup and the menu share every key.
FocusScope {
  id: root

  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family
  readonly property color dim: {
    var c = Model.secondaryText(foreground, Commons.Color.popups.background)
    return Qt.rgba(c.r, c.g, c.b, 1)
  }

  // KeyboardPanel focuses this directly: handing it the FocusScope instead
  // would restore whichever child held focus last, stale filter field included.
  readonly property alias keyTarget: keyCatcher

  // The binding graph, one way only. Left of the arrow is natural height, which
  // names content implicitHeights and Style tokens; right is assigned height,
  // which names root.height and its descendants. No identifier is in both, so
  // there is no back edge:
  //   header/footer/bodyNatural -> implicitHeight -> host -> root.height
  //     -> bodyHeight -> body.height -> each body child
  readonly property int chromeHeight: headerBlock.implicitHeight
    + footerBlock.implicitHeight + legendHeight + Style.spacing.panelGap * 2
  readonly property int legendHeight: rowKeys.wanted ? rowKeys.height + Style.spacing.md : 0
  readonly property bool legendFits: Model.legendFits(root.height, chromeHeight, bodyNatural, Style.space(160))
  readonly property int hiddenCount: Model.hiddenCount(MicrovmState.viewAllRows, MicrovmState.showStopped)
  // One object for the empty text and the digit keys, so they cannot disagree.
  readonly property var emptyInputs: ({
    remote: MicrovmState.remoteView,
    everLoaded: MicrovmState.everLoaded,
    reachable: root.remoteHost !== "" || MicrovmState.reachable,
    listError: root.remoteHost !== "" ? "" : MicrovmState.listError,
    upstreamError: root.remoteHost !== "" ? root.features.upstreamError : MicrovmState.upstreamError,
    filtered: MicrovmState.viewRows.length > 0,
    showStopped: MicrovmState.showStopped,
    hidden: root.hiddenCount,
    presets: MicrovmState.presets.length
  })
  readonly property int bodyNatural: root.mode === "form" ? createForm.implicitHeight
    : root.mode === "log" ? logView.implicitHeight
    : root.mode === "review" ? review.implicitHeight
    : root.mode === "secrets" ? secretsPane.implicitHeight
    : root.mode === "forwarding" ? forwardingPane.implicitHeight
    : root.mode === "hosts" ? hostsPane.implicitHeight
    : list.implicitHeight + (emptyState.visible ? emptyState.implicitHeight : 0)
  implicitHeight: chromeHeight + bodyNatural
  // 0 before the host has sized us -- first frame, and the keep-loaded reopen --
  // so the view falls back to its natural height exactly as it did before.
  readonly property int bodyHeight: root.height > 0
    ? Model.bodyBudget(root.height, chromeHeight - (legendFits ? 0 : legendHeight)) : bodyNatural

  signal closeRequested()
  signal switchPanelRequested(int direction)

  // ------------------------------------------------------------------ state

  // list | form | review | log | secrets | forwarding | hosts. Every mode but the list owns the
  // keyboard while open.
  property string mode: "list"
  // Which host this view is in ("bar" or "menu"); it owns the agent calls it starts.
  property string surface: ""
  // Per view: the other surface's call is not this view's error.
  property string agentNotice: ""
  readonly property string otherSurfaceText: "the other surface is asking the agent"

  property string filterText: ""

  property var confirmAction: null
  property string confirmMessage: ""
  property string confirmLabel: "Delete"
  property bool confirmOpen: false
  // Bound by the host: only the surface that is showing may ask.
  property bool opened: false

  // "list" or "overview" (the same rows as cards, with live readings).
  property string view: "list"
  readonly property bool wantsStats: opened && mode === "list" && view === "overview" && remoteHost === ""
  property bool holdsStats: false
  onWantsStatsChanged: {
    if (wantsStats && !holdsStats) { MicrovmState.acquire("stats"); holdsStats = true }
    else if (!wantsStats && holdsStats) { MicrovmState.release("stats"); holdsStats = false }
  }
  Component.onDestruction: {
    if (holdsStats && MicrovmState) { MicrovmState.release("stats"); holdsStats = false }
  }

  Connections {
    target: MicrovmState
    // Deferred: featureState follows upstreamReady in the same pass.
    function onUpstreamReadyChanged() { Qt.callLater(root.openRequestedForm) }
    function onPermanentWritten(name, owner) {
      if (root.opened && owner === root.surface && !root.confirmOpen)
        root.ask(function() { root.apply() }, "Apply now? nixarchy-apply rebuilds the whole system from apps.nix, in a terminal.", "Apply")
    }
    function onForceOfferChanged() {
      var offer = MicrovmState.forceOffer
      if (root.forceAsking && (!offer || offer.epoch !== root.forceAsking)) root.closeConfirm()
      root.offerForce()
    }
  }

  // The forced-stop question (#69): the epoch being asked, 0 for none. It opens
  // by itself, so only a keyboard move to "Force stop" and then Enter confirms
  // it: never y (copy name in the list), a hover or a click.
  property int forceAsking: 0
  property bool forceArmed: false
  // The Enter that answered the question, until it is released: its
  // auto-repeat must not reach the list and act on the row under the cursor.
  property bool swallowEnter: false
  onOpenedChanged: root.offerForce()
  onModeChanged: root.offerForce()

  function offerForce() {
    var offer = MicrovmState.forceOffer
    if (!root.opened || root.mode !== "list" || root.confirmOpen || !offer || root.remoteHost !== "") return
    var name = offer.name, epoch = offer.epoch
    ask(function() { MicrovmState.forceStop(name, epoch) }, Model.forceStopMessage(name), "Force stop")
    root.forceAsking = epoch
    root.forceArmed = false
  }

  function declineForce() {
    MicrovmState.declineForce(root.forceAsking)
    closeConfirm()
  }
  property bool helpOpen: false
  onHelpOpenChanged: {
    if (helpOpen) formRequest = null
    Qt.callLater(root.focusForMode)
  }

  property int cursorIndex: 0
  // The cursor's identity. cursorIndex is a cache of where this key currently
  // sits, so a list that re-sorts under the user moves the cursor with the
  // machine instead of leaving it on a slot (#21).
  property string cursorKey: ""
  property bool cursorActive: false
  property bool cursorFromKeyboard: false

  // The menu is read from further away than a bar popup, so each
  // text role moves up one rung of the host's own ladder. Not a multiplier: the
  // rungs all derive from [font] base-size, so the menu tracks the desktop text
  // size instead of pulling a fixed percentage away from it, and nothing is
  // magnified after layout.
  //
  // caption -> title is required, not chosen. It is what lands this view's text
  // on the same rung as PanelHero's hardcoded title (:57) and ConfirmDialog's
  // message (:76-79), which take no size property. Verified on a real display
  // in nixarchy.devenv with both components unmodified (#27).
  property bool large: false
  readonly property var fontSize: root.large
    ? ({ caption: Style.font.title, body: Style.font.heading,
         display: Style.font.displayLarge, iconSmall: Style.font.icon,
         icon: Style.font.display })
    : ({ caption: Style.font.caption, body: Style.font.body,
         display: Style.font.display, iconSmall: Style.font.iconSmall,
         icon: Style.font.icon })

  // ------------------------------------------------------------- derivation

  // The host on screen, "" for this machine. A row of one host must not stay
  // highlighted as its namesake on the next.
  readonly property string remoteHost: MicrovmState.remoteHost
  onRemoteHostChanged: {
    root.presetArmed = false
    root.cursorActive = false
    root.cursorKey = ""
    root.cursorIndex = 0
    Qt.callLater(root.offerForce)
  }

  readonly property var rows: Model.filterRows(MicrovmState.viewRows, filterText)
  readonly property var cursorRow: Model.rowByKey(rows, cursorKey)
  readonly property var features: MicrovmState.viewFeatures
  readonly property var listActions: Model.listActions(features, MicrovmState.viewCounts, MicrovmState.presets.length)
  // p was pressed: the next key picks a preset or cancels, and nothing else.
  property bool presetArmed: false

  onRowsChanged: {
    var c = Model.resolveCursor(rows, root.cursorKey, root.cursorIndex)
    root.cursorKey = c.key
    root.cursorIndex = c.index
  }

  // ------------------------------------------------------------ lifecycle

  // Called every time the surface opens: fresh cursor, empty filter, back to
  // the list. Never touches the stream or its log: a build in flight
  // survives any number of closes.
  function reset() {
    formRequest = null
    clearForwarding()
    mode = "list"
    presetArmed = false
    view = MicrovmState.settings.overviewByDefault === true ? "overview" : "list"
    cursorActive = false
    cursorIndex = 0
    cursorKey = ""
    filterText = ""
    filterField.text = ""
    filterField.focus = false
    MicrovmState.lastError = ""
    helpOpen = false
    swallowEnter = false   // a release lost while the surface was shut
    formThere = null
    closeConfirm()
    Qt.callLater(root.focusForMode)
  }

  // Deferred, and decided by the mode at the time it runs, so an open that
  // lands straight in the form (IPC create) keeps the form's focus.
  // Exactly one item holds the keyboard, and which one is a function of state,
  // never of where focus happened to be. "confirm" and "list" both land on
  // keyCatcher: the host's ConfirmDialog is a plain Item with no focus property
  // and no Keys handler, so it cannot hold focus itself. keyCatcher is
  // focus: true and returns from its own handler while blocked, so the key
  // bubbles to keyRoot's Keys.onPressed, which feeds confirmDialog.handleKey.
  // Focusing it is therefore how a question takes the keyboard *away from the
  // filter*, which is the whole fix.
  function focusForMode() {
    // A Qt.callLater can land after the view is destroyed, when the Model import is null.
    if (!Model) return
    var target = Model.focusTarget({ mode: root.mode, confirmOpen: root.confirmOpen, helpOpen: root.helpOpen })
    if (target === "help") helpSheet.forceActiveFocus()
    else if (target === "log") logView.forceActiveFocus()
    else if (target === "form") createForm.focusCurrent()
    else if (target === "review") review.forceActiveFocus()
    else if (target === "secrets") secretSourceItem.forceActiveFocus()
    else if (target === "forwarding") focusForwarding(0)
    else if (target === "hosts") hostsPane.forceActiveFocus()
    else {
      // Taking focus away from the filter is the operation, not a tidy-up:
      // keyCatcher's `blocked` includes filterField.activeFocus, so leaving the
      // filter focused swallows every row key. reset() cleared it and
      // focusForMode did not, so the paths that call this without going through
      // reset() -- Menu.qml's onVisibleChanged, and every mode change back to
      // the list -- left the filter holding the keyboard.
      filterField.focus = false
      keyCatcher.forceActiveFocus()
    }
  }

  // A form asked for before the checks finished, opened when they do. Going
  // anywhere else first drops it.
  property var formRequest: null
  function openRequestedForm() {
    var r = root.formRequest
    if (!r || !MicrovmState.upstreamReady) return
    if (root.remoteHost) { root.formRequest = null; return }   // it was asked for this machine
    openForm(r.kind, r.field, r.preset)
  }

  // c, IPC create, or the menu's {"create":true}. preset: its index, if one was picked.
  function openForm(kind, field, preset) {
    root.formRequest = null
    if (root.remoteHost) { openFormThere(); return }
    if (!MicrovmState.featureState.upstreamOk) {
      // While checking, the line under the list says so by itself.
      if (MicrovmState.upstreamReady) MicrovmState.lastError = MicrovmState.upstreamError
      else root.formRequest = { kind: kind, field: field, preset: preset }
      return
    }
    setMode("form")
    // The form binds agentError; clearing it there would break the binding
    // (#7). #23 owns the agent's lifecycle, so this goes through its API
    // rather than writing the property directly.
    MicrovmState.resetAgent(root.surface)
    createForm.start(kind || "disposable", field)
    if (preset !== undefined) createForm.pickPreset(preset)
  }

  // The form for the host on screen, with what that host has now. A copy, so a
  // host that is left leaves what was typed as it is; submitting checks again.
  // null: the form is about this machine.
  property var formThere: null

  function openFormThere() {
    var there = MicrovmState.remote
    var why = Model.hiddenReason(null, root.features, "create")
    if (!why && !there.templates) why = "the templates of " + there.host + " are not read yet"
    if (why) { MicrovmState.lastError = why; return }
    setMode("form")
    MicrovmState.lastError = ""
    root.formThere = { target: MicrovmState.target, rows: there.allRows, templates: there.templates, features: there.features }
    createForm.start("disposable", "name")
  }

  // m on a row: the template of a disposable VM, every field of a
  // permanent one.
  function openEdit(row) {
    setMode("form")
    MicrovmState.lastError = ""   // "close it and edit again" has been done
    MicrovmState.resetAgent(root.surface)
    createForm.startEdit(row)
  }

  // d on a row: the create form with that VM's settings.
  function openDuplicate(row) {
    setMode("form")
    MicrovmState.lastError = ""
    MicrovmState.resetAgent(root.surface)
    createForm.startDuplicate(row)
  }

  // A permanent form, valid: show the exact line and the commands first.
  property var reviewForm: null
  readonly property string reviewSnippet: reviewForm ? (Model.machineSnippet(reviewForm, MicrovmState.allRows, MicrovmState.templates, MicrovmState.home, MicrovmState.vmStateDir, MicrovmState.featureState) || "") : ""
  readonly property var reviewArgvs: reviewForm ? (Model.submitArgvs(reviewForm, MicrovmState.allRows, MicrovmState.templates, MicrovmState.home, MicrovmState.vmStateDir, MicrovmState.featureState) || []) : []

  function openReview(form) {
    root.reviewForm = form
    reviewScroll.contentY = 0
    setMode("review")
  }

  function backToForm() {
    setMode("form")
    Qt.callLater(createForm.focusCurrent)
  }

  // j/k and the arrows in the review: one line, kept inside the content.
  function scrollReview(dir) {
    var line = Math.ceil(root.fontSize.caption * 1.4)
    var max = Math.max(0, reviewScroll.contentHeight - reviewScroll.height)
    reviewScroll.contentY = Math.max(0, Math.min(max, reviewScroll.contentY + dir * line))
  }

  // A refused submit changes nothing. It used to clear reviewForm and go back
  // to the list regardless, so filling out a permanent VM while a build ran
  // threw every field away and showed a busy notice instead. The footer already
  // says why, in both the form and the review.
  function submitForm(form) {
    if (!(root.formThere ? MicrovmState.changeRemote(root.formThere.target, "create", form) : MicrovmState.submit(form, root.surface))) return
    root.reviewForm = null
    setMode(Model.startAfterCreate(form) ? "log" : "list")
  }

  // o: back to whatever the last build printed. Nothing to show until a
  // detached run has streamed (nixarchy#762).
  function openLog() {
    if (MicrovmState.log.length === 0) return
    setMode("log")
  }

  function setMode(next) {
    root.formRequest = null
    // Read the old mode before assigning: leaving the form ends any call it
    // started, so a reply cannot land against a form that is gone.
    if (root.mode === "form" && next !== "form") { MicrovmState.resetAgent(root.surface); root.formThere = null }
    // Whatever was typed into the secrets fields goes with the mode, a mistaken paste included.
    if (root.mode === "secrets" && next !== "secrets") { secretName.text = ""; secretRef.text = ""; root.secretProblem = "" }
    if (root.mode === "forwarding" && next !== "forwarding") clearForwarding()
    root.mode = next
    root.agentNotice = ""
    root.helpOpen = false
    Qt.callLater(root.focusForMode)
  }

  // Called when the surface closes.
  function dismiss() {
    formRequest = null
    presetArmed = false
    if (mode === "secrets" || mode === "forwarding" || mode === "hosts") setMode("list")
    view = "list"
    helpOpen = false
    agentNotice = ""
    closeConfirm()
    // A call left running when the surface closes kept claude alive for up to
    // 90 s and made the next i a silent no-op. The stream and the log are
    // deliberately untouched.
    MicrovmState.resetAgent(root.surface)
  }

  // --------------------------------------------------------------- actions

  // Every row button and key ends up here, so this is the one place a verb
  // turns into something that happens. The singleton asks actionsFor again
  // before running anything, so a stale button cannot slip past.
  function dispatch(key, verb) {
    root.formRequest = null
    var host = MicrovmState.remoteHost
    var row = Model.rowByKey(MicrovmState.viewAllRows, key)
    if (!row) return
    if (verb === "console") { if (MicrovmState.console_(row, host)) root.closeRequested(); return }
    if (verb === "logs") { if (MicrovmState.logs(row, host)) root.closeRequested(); return }
    if (verb === "copy") { MicrovmState.copyName(row.name); return }
    if (host !== "") { changeThere(row, verb); return }
    if (verb === "copySsh") { MicrovmState.copySsh(row); return }
    if (verb === "duplicate") { if (Model.actionFor(row, root.features, "duplicate")) openDuplicate(row); return }
    if (verb === "remove") { askRemove(row); return }
    if (verb === "edit") { if (Model.actionFor(row, root.features, "edit")) openEdit(row); return }
    if (verb === "secrets") { openSecrets(row); return }
    if (verb === "startForwarding") { openForwarding(row); return }
    if (verb === "start") { if (MicrovmState.start(row) && row.kind === "disposable") setMode("log") }
    else if (verb === "startConsole") { if (MicrovmState.start(row, true)) setMode("log") }
    else if (verb === "stop") MicrovmState.stop(row)
    else if (verb === "restart") { if (MicrovmState.restart(row) && row.kind === "disposable") setMode("log") }
  }

  // The question keeps the host and the VM it is about; changeRemote refuses
  // when either is another by the time of the answer.
  function changeThere(row, verb) {
    var why = Model.hiddenReason(row, root.features, verb)
    if (why) { MicrovmState.lastError = why; return }
    if (MicrovmState.mutating) { MicrovmState.lastError = MicrovmState.busyText(); return }
    var target = MicrovmState.target
    function go() {
      if (MicrovmState.changeRemote(target, verb, row) && verb !== "stop" && verb !== "remove") setMode("log")
    }
    var question = Model.remoteQuestion(verb, row, target.host)
    if (question) ask(go, question.message, question.label)
    else go()
  }

  function keyAtCursor(key) {
    if (!cursorActive || !cursorRow) return
    var verb = Model.verbForKey(cursorRow, root.features, key)
    if (verb) { dispatch(cursorRow.key, verb); return }
    if (root.remoteHost === "") return
    var why = Model.hiddenReason(cursorRow, root.features, Model.verbMeant(cursorRow, key))
    if (why && Model.verbMeant(cursorRow, key)) MicrovmState.lastError = why
  }

  function apply() {
    if (MicrovmState.apply()) root.closeRequested()
  }

  property string forwardingKey: ""
  readonly property var forwardingRow: Model.rowByKey(MicrovmState.allRows, root.forwardingKey)
  readonly property var forwardingAction: Model.actionFor(root.forwardingRow, root.features, "startForwarding")

  function clearForwarding() {
    root.forwardingKey = ""
    sshLane.checked = false
    gpgLane.checked = false
  }

  function openForwarding(row) {
    var action = Model.actionFor(row, root.features, "startForwarding")
    if (!action || !action.enabled) return
    clearForwarding()
    root.forwardingKey = row.key
    setMode("forwarding")
  }

  function submitForwarding() {
    if (!root.opened || root.mode !== "forwarding" || root.confirmOpen) return
    var row = Model.rowByKey(MicrovmState.allRows, root.forwardingKey)
    var selected = []
    if (sshLane.visible && sshLane.checked) selected.push("ssh")
    if (gpgLane.visible && gpgLane.checked) selected.push("gpg")
    if (selected.length && MicrovmState.startForwarding(row, selected)) setMode("log")
  }

  function focusForwarding(direction) {
    var controls = [sshLane, gpgLane, forwardingStart, forwardingCancel].filter(function(control) {
      return control.visible && control.enabled
    })
    if (!controls.length) return
    var current = controls.findIndex(function(control) { return control.activeFocus })
    var next = direction === 0 || current === -1
      ? (direction < 0 ? controls.length - 1 : 0)
      : (current + direction + controls.length) % controls.length
    controls[next].forceActiveFocus()
  }

  function handleForwardingKey(event) {
    if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab) {
      focusForwarding(event.key === Qt.Key_Backtab || (event.modifiers & Qt.ShiftModifier) ? -1 : 1)
    } else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
      if (forwardingStart.activeFocus && forwardingStart.enabled) submitForwarding()
      else if (forwardingCancel.activeFocus) setMode("list")
    } else if (event.key === Qt.Key_Escape) {
      setMode("list")
    } else {
      return
    }
    event.accepted = true
  }

  // ---------------------------------------------------------- secrets
  //
  // Only a name, a source and a pointer are ever typed here. A typed value
  // goes into a terminal that nixarchy-vm reads, never into this view.

  property string secretsKey: ""
  property string secretSource: "op"
  property string secretProblem: ""
  readonly property var secretsRow: secretsKey !== "" ? Model.rowByKey(MicrovmState.allRows, secretsKey) : null

  function openSecrets(row) {
    if (!Model.actionFor(row, root.features, "secrets")) return
    root.secretsKey = row.key
    root.secretSource = "op"
    root.secretProblem = ""
    secretName.text = ""
    secretRef.text = ""
    setMode("secrets")
  }

  function cycleSecretSource(delta) {
    var list = Model.SECRET_SOURCES
    setSecretSource(list[(list.indexOf(root.secretSource) + delta + list.length) % list.length])
  }

  function setSecretSource(source) {
    root.secretSource = source
    if (root.secretSource === "typed") secretRef.text = ""
    root.secretProblem = ""
  }

  function submitSecret() {
    var row = root.secretsRow
    if (!row) { setMode("list"); return }
    var problem = Model.secretSubmitProblem(secretName.text, root.secretSource, secretRef.text)
    if (problem) { root.secretProblem = problem; return }
    if (MicrovmState.importSecret(row, secretName.text, root.secretSource, secretRef.text)) {
      secretRef.text = ""
      setMode("list")
    } else root.secretProblem = MicrovmState.lastError
  }

  function askClearSecrets() {
    var row = root.secretsRow
    if (!row) return
    if (MicrovmState.mutating) { root.secretProblem = MicrovmState.busyText(); return }
    var key = row.key
    ask(function() {
      var r = Model.rowByKey(MicrovmState.allRows, key)
      if (r && MicrovmState.clearSecrets(r)) root.setMode("list")
    }, "Clear every secret of " + row.name + "? The VM gets none at its next start.", "Clear")
  }

  // Tab order: source, name, then the reference when the source has one.
  function secretsNav(event, from) {
    var order = [secretSourceItem, secretName].concat(root.secretSource === "typed" ? [] : [secretRef])
    if (event.key === Qt.Key_Escape) { setMode("list"); return true }
    if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) { submitSecret(); return true }
    if (event.key === Qt.Key_Tab || event.key === Qt.Key_Backtab) {
      var at = order.indexOf(from)
      var step = event.key === Qt.Key_Backtab ? -1 : 1
      order[(at + step + order.length) % order.length].forceActiveFocus()
      return true
    }
    return false
  }

  // --------------------------------------------------------------- hosts

  property int hostIndex: 0
  property string hostNotice: ""
  // Where the build in the log, and the change under way, belong.
  readonly property string logTitle: MicrovmState.streamTitle + (MicrovmState.streamTitle ? Model.hostTail(MicrovmState.streamHost, root.remoteHost) : "")

  function openHosts() {
    root.hostNotice = ""
    root.hostIndex = 0
    MicrovmState.readHosts()
    setMode("hosts")
  }

  function showHostAt(index) {
    var row = MicrovmState.hostRows[index]
    if (!row) return
    root.hostIndex = index
    root.hostNotice = row.shown && !(MicrovmState.remote && MicrovmState.remote.phase === "failed") ? "" : MicrovmState.showHost(row.name)
    if (root.hostNotice === "") setMode("list")
  }

  function flipHostAt(index) {
    var row = MicrovmState.hostRows[index]
    if (!row) return
    root.hostIndex = index
    root.hostNotice = ""
    if (row.name !== "") MicrovmState.setHostOn(row.name, !row.on)
  }

  function hostsKey(event) {
    var last = MicrovmState.hostRows.length - 1
    if (event.key === Qt.Key_Escape || event.text === "h") setMode("list")
    else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) showHostAt(root.hostIndex)
    else if (event.key === Qt.Key_Space) flipHostAt(root.hostIndex)
    else if (event.key === Qt.Key_Down || event.key === Qt.Key_Tab || event.text === "j") root.hostIndex = Math.min(last, root.hostIndex + 1)
    else if (event.key === Qt.Key_Up || event.key === Qt.Key_Backtab || event.text === "k") root.hostIndex = Math.max(0, root.hostIndex - 1)
    else return
    event.accepted = true
  }

  // ---------------------------------------------------------- confirmation

  function ask(action, message, label) {
    root.confirmAction = action
    root.confirmMessage = message
    root.confirmLabel = label
    // Cancel is the default answer to every question asked here. The shell's
    // ConfirmDialog would otherwise default to its confirm button.
    confirmDialog.selectedIndex = 0
    root.confirmOpen = true
    Qt.callLater(root.focusForMode)
  }

  function askRemove(row) {
    if (!Model.actionFor(row, root.features, "remove")) return
    if (MicrovmState.mutating) { MicrovmState.lastError = MicrovmState.busyText(); return }
    var key = row.key
    ask(function() {
      var r = Model.rowByKey(MicrovmState.allRows, key)
      if (r) MicrovmState.remove(r)
    }, Model.removeMessage(row, MicrovmState.vmStateDir), row.kind === "permanent" ? "Remove" : "Delete")
  }

  function closeConfirm() {
    root.confirmOpen = false
    root.confirmAction = null
    root.forceAsking = 0
    root.forceArmed = false
    Qt.callLater(root.focusForMode)
    // A forced-stop offer waiting behind another question asks once it is gone.
    Qt.callLater(root.offerForce)
  }

  function handleForceKey(event) {
    if (event.text === "n" || event.key === Qt.Key_Escape) { root.declineForce(); return }
    if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) {
      root.swallowEnter = true
      if (root.forceArmed && confirmDialog.selectedIndex === 1) root.confirmAccepted()
      else root.declineForce()
      return
    }
    if (event.key === Qt.Key_Left || event.key === Qt.Key_Right || event.key === Qt.Key_Tab ||
        event.key === Qt.Key_Backtab || event.text === "h" || event.text === "l") {
      confirmDialog.handleKey(event)
      root.forceArmed = confirmDialog.selectedIndex === 1
    }
    // Anything else, y included, does nothing.
  }

  function confirmAccepted() {
    var action = root.confirmAction
    closeConfirm()
    if (action) action()
  }

  // -------------------------------------------------------------- keyboard

  // Up from the first row lands in the filter, the mirror of the Down key
  // that walks out of it; the first Down lands on the first row
  // (Model.stepCursor).
  function moveCursor(delta) {
    root.formRequest = null
    var next = Model.stepCursor(cursorActive, cursorIndex, delta, rows.length)
    if (next.toFilter) {
      filterField.forceActiveFocus()
      cursorActive = false
      return
    }
    cursorActive = true
    cursorFromKeyboard = true
    cursorIndex = next.index
    cursorKey = next.index >= 0 && next.index < rows.length ? rows[next.index].key : ""
  }

  // A key the list no longer holds is a no-op: hover can fire from a delegate
  // the poll has already moved or removed, and losing the user's selection to a
  // stale pointer event is the bug this issue fixes, wearing a different hat.
  function setCursor(key) {
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].key === key) {
        formRequest = null
        cursorActive = true
        cursorFromKeyboard = false
        cursorKey = key
        cursorIndex = i
        return
      }
    }
  }

  function handleTextKey(key) {
    root.formRequest = null
    if (root.presetArmed) {
      root.presetArmed = false
      var armedPick = Model.presetIndex(key, MicrovmState.presets.length)
      if (armedPick >= 0 && root.listActions.presetPick) {
        openForm("disposable", "name", armedPick)
      }
      return
    }
    if (key === "h") { openHosts(); return }
    if (root.remoteHost !== "" && Model.changesSomething(key)) { MicrovmState.localOnly(); return }
    if (key === "?") { root.helpOpen = true; return }
    if (key === "p") { if (root.listActions.presetPick) root.presetArmed = true; return }
    if (key === "/") { filterField.forceActiveFocus(); return }
    if (key === "u") { MicrovmState.refreshNow(); return }
    if (key === "v") { root.view = root.view === "overview" ? "list" : "overview"; return }
    if (key === "z") { MicrovmState.stoppedChoice = !MicrovmState.showStopped; return }
    if (key === "n") { MicrovmState.sortByName = !MicrovmState.sortByName; return }
    if (key === "a") { if (root.listActions.apply) apply(); return }
    if (key === "o") { openLog(); return }
    var pick = Model.presetIndex(key, MicrovmState.presets.length)
    if (pick >= 0 && Model.startHere(root.emptyInputs)) {
      openForm("disposable", "name", pick)
      return
    }
    if (key === "c") { openForm("disposable", "name"); return }
    if (key === "i") {
      if (!root.listActions.assist) return
      if (MicrovmState.agentBusyFor(root.surface)) { root.agentNotice = root.otherSurfaceText; return }
      openForm("disposable", "describe")
      return
    }
    // Above the row keys so it can never be read as a lower-case x, which
    // deletes. Capital X only, and only while the offer stands.
    if (key === "X") { if (MicrovmState.canGiveUp) MicrovmState.abandon(); return }
    if (key === "S") {
      if (!root.listActions.stopAgents) return
      var epoch = MicrovmState.stopAgentsEpoch
      ask(function() { MicrovmState.stopAgents(epoch) },
        "Stop all currently running agent-owned disposable VMs? The host selects them when you confirm, regardless of the filter.",
        "Stop agent VMs")
      return
    }
    // Row keys: only what actionsFor lists for the row under the cursor.
    if ("esrlmxyYtfd".indexOf(key) !== -1 && key.length === 1) keyAtCursor(key === "e" ? "enter" : key)
  }

  readonly property var footerKeys: Model.listLegend(root.listActions, {
    hosts: true, presetArmed: root.presetArmed, presets: MicrovmState.presets, log: MicrovmState.log.length > 0,
    overview: root.view === "overview", showStopped: MicrovmState.showStopped, byName: MicrovmState.sortByName })

  // A footer button does what its key does.
  function footerKey(key) {
    if (key !== "esc") handleTextKey(key)
    else if (root.presetArmed) root.presetArmed = false
    else root.closeRequested()
  }

  // The hint under the list: why the obvious key is not there for this row.
  readonly property string hintText: {
    if (!cursorActive || !cursorRow) return ""
    var why = Model.hiddenReason(cursorRow, root.features, "console")
    if (why) return "enter: " + why
    if (root.remoteHost !== "") return ""
    why = Model.hiddenReason(cursorRow, root.features, "edit")
    if (why) return "m: " + why
    return ""
  }

  // ----------------------------------------------------------------- view

  // The confirmation lives outside PanelKeyCatcher on purpose: the catcher
  // goes `blocked` while a question is open, so the unhandled key bubbles
  // out to here and the dialog answers it.
  Item {
    id: keyRoot
    anchors.fill: parent

    Keys.onReleased: function(event) {
      if ((event.key === Qt.Key_Return || event.key === Qt.Key_Enter) && !event.isAutoRepeat) root.swallowEnter = false
    }

    Keys.onPressed: function(event) {
      if (!root.confirmOpen) {
        if (root.mode === "forwarding") root.handleForwardingKey(event)
        // A build on another host may hang there; one here has no way out by key.
        else if (root.mode === "log" && event.text === "X" && MicrovmState.opHost !== "" && MicrovmState.canGiveUp) {
          MicrovmState.abandon()
          event.accepted = true
        }
        return
      }
      // ConfirmDialog.handleKey knows Escape, Left/Right/Tab/Backtab and
      // Return/Enter, and nothing else -- there is no y and no n anywhere in
      // it. The keys the docs promise have to be answered here.
      if (root.forceAsking) { root.handleForceKey(event); event.accepted = true; return }
      if (event.text === "y") { root.confirmAccepted(); event.accepted = true; return }
      if (event.text === "n") { root.closeConfirm(); event.accepted = true; return }
      if (confirmDialog.handleKey(event)) event.accepted = true
    }

    // The shell's catcher reads l as "right" and X as "delete" and hands on
    // neither, and h as "left", so the list takes those three first.
    Item {
      id: earlyKeys
      Keys.onPressed: function(event) {
        if (keyCatcher.blocked || (event.text !== "l" && event.text !== "X" && event.text !== "h")) return
        root.handleTextKey(event.text)
        event.accepted = true
      }
    }

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      Keys.forwardTo: [earlyKeys]
      blocked: filterField.activeFocus || root.confirmOpen || root.mode !== "list"

      onActiveFocusChanged: if (activeFocus && root.mode !== "list") Qt.callLater(root.focusForMode)

      onMoveRequested: function(dx, dy) {
        if (root.presetArmed) { root.presetArmed = false; return }
        if (dy !== 0) root.moveCursor(dy)
      }
      onActivateRequested: {
        if (root.swallowEnter) return
        if (root.presetArmed) { root.presetArmed = false; return }
        root.formRequest = null
        root.keyAtCursor("enter")
      }
      onDeleteRequested: {
        root.formRequest = null
        if (root.presetArmed) { root.presetArmed = false; return }
        if (root.remoteHost !== "") root.keyAtCursor("x")
        else if (root.cursorActive && root.cursorRow) root.askRemove(root.cursorRow)
      }
      onCloseRequested: {
        if (root.presetArmed) { root.presetArmed = false; return }
        root.closeRequested()
      }
      onTabRequested: function(direction) {
        if (root.presetArmed) { root.presetArmed = false; return }
        root.switchPanelRequested(direction)
      }
      onTextKey: function(text) { root.handleTextKey(text) }

      // Three blocks, not a Column: the header and the footer take their
      // natural heights at the top and bottom, and the body gets whatever is
      // left. That is what lets the view consume the height its host gives it
      // instead of only reporting the height its content wants.
      Column {
        id: headerBlock
        anchors { top: parent.top; left: parent.left; right: parent.right }
        spacing: Style.spacing.panelGap

        PanelHero {
          title: "MicroVMs" + (root.remoteHost !== "" ? " on " + root.remoteHost : "")
          meta: MicrovmState.remoteView
            ? Model.remoteSummary(MicrovmState.viewAllRows, MicrovmState.remoteView, root.features.upstreamError)
            : root.view === "overview"
            ? Model.overviewSummaryText(MicrovmState.allRows, MicrovmState.stats, MicrovmState.meminfo,
                { reachable: MicrovmState.reachable, listError: MicrovmState.listError, upstreamError: MicrovmState.upstreamError })
            : Model.summaryText(MicrovmState.allRows, MicrovmState.reachable, MicrovmState.listError, MicrovmState.upstreamError)
          foreground: root.remoteHost !== "" ? Commons.Color.accent : root.foreground
          fontFamily: root.fontFamily
          iconOpacity: MicrovmState.viewCounts.running > 0 ? 1.0 : 0.5

          iconComponent: Text {
            text: Model.Glyph.vm
            color: MicrovmState.viewCounts.failing > 0 ? Commons.Color.urgent : root.foreground
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.display
          }

          trailingControl: Row {
            spacing: Style.spacing.sm

            PanelActionButton {
              // Only in the list: it would replace a form being filled in.
              visible: root.mode === "list" && root.listActions.create
              iconText: Model.Glyph.plus
              tooltipText: "New VM  (c)"
              foreground: root.foreground
              fontFamily: root.fontFamily
              onClicked: root.handleTextKey("c")
            }

            PanelActionButton {
              visible: root.mode === "list"
              iconText: Model.Glyph.hosts
              tooltipText: "Hosts  (h)"
              foreground: root.remoteHost !== "" ? Commons.Color.accent : root.foreground
              fontFamily: root.fontFamily
              onClicked: root.handleTextKey("h")
            }

            PanelActionButton {
              iconText: Model.Glyph.keyboard
              tooltipText: "Keyboard shortcuts  (?)"
              foreground: root.foreground
              fontFamily: root.fontFamily
              onClicked: root.helpOpen = !root.helpOpen
            }

            PanelActionButton {
              iconText: Model.Glyph.refresh
              tooltipText: "Refresh  (u)"
              foreground: root.foreground
              fontFamily: root.fontFamily
              onClicked: MicrovmState.refreshNow()

              RotationAnimation on rotation {
                running: MicrovmState.remote ? MicrovmState.remote.busy : MicrovmState.loading
                from: 0
                to: 360
                duration: 900
                loops: Animation.Infinite
                onRunningChanged: if (!running) rotation = 0
              }
            }

            PanelActionButton {
              visible: root.listActions.apply
              iconText: Model.Glyph.apply
              tooltipText: "Apply queued changes: nixarchy-apply in a terminal  (a)"
              foreground: root.foreground
              hoverColor: Commons.Color.accent
              fontFamily: root.fontFamily
              onClicked: root.apply()
            }
          }
        }

        TextField {
          id: filterField
          visible: root.mode === "list"
          width: parent.width
          foreground: root.foreground
          // The operator stays on the first line: a line that ends on a
          // complete expression gets a semicolon inserted for it, and the
          // rest of the binding is quietly dropped.
          placeholderText: Model.Glyph.search + "  Filter VMs" +
            (activeFocus ? "" : "   /")
          onTextChanged: {
            root.filterText = text
            var c = Model.resolveCursor(root.rows, "", 0)
            root.cursorKey = c.key
            root.cursorIndex = c.index
          }
          onActiveFocusChanged: if (activeFocus) root.formRequest = null
          Keys.onEscapePressed: {
            if (text.length > 0) text = ""
            else keyCatcher.forceActiveFocus()
          }
          Keys.onDownPressed: {
            keyCatcher.forceActiveFocus()
            root.moveCursor(0)
          }
        }
      }

      Item {
        id: body
        clip: true
        height: root.bodyHeight
        anchors {
          top: headerBlock.bottom
          topMargin: Style.spacing.panelGap
          left: parent.left
          right: parent.right
        }

        CreateForm {
          id: createForm
          visible: root.mode === "form"
          anchors.fill: parent
          host: root.formThere ? root.formThere.target.host : ""
          rows: root.formThere ? root.formThere.rows : MicrovmState.allRows
          templates: root.formThere ? root.formThere.templates : MicrovmState.templates
          sshKeys: MicrovmState.sshKeys
          // This machine's, whatever the other surface shows, unless opened for a host.
          features: root.formThere ? root.formThere.features : MicrovmState.featureState
          covered: root.helpOpen
          hostHome: MicrovmState.home
          foreground: root.foreground
          dim: root.dim
          fontFamily: root.fontFamily
          fontSize: root.fontSize
          surface: root.surface
          thinking: MicrovmState.thinking && MicrovmState.agentOwner === root.surface
          agentError: root.agentNotice !== "" ? root.agentNotice : MicrovmState.agentOwner === root.surface ? MicrovmState.agentError : ""
          onSubmitted: function(form) { root.submitForm(form) }
          onReviewRequested: function(form) { root.openReview(form) }
          onCanceled: root.setMode("list")
          onDescribeRequested: function(text) {
            var said = MicrovmState.askAgent(text, root.surface)
            root.agentNotice = said === "busy" ? root.otherSurfaceText
              : said === "remote" ? "switch back to this machine first: esc, then h" : ""
          }
          onCancelAgentRequested: MicrovmState.cancelAgent(root.surface)

          // The agent's proposal, once it arrives: converted per field,
          // dropped into the form, and validated as if typed. The user
          // still Tabs through it and presses Enter.
          Connections {
            target: MicrovmState
            // The other surface's call has ended, so its notice no longer holds.
            function onThinkingChanged() { if (!MicrovmState.thinking) root.agentNotice = "" }
            function onAgentFormChanged() {
              if (!MicrovmState.agentForm || root.mode !== "form" || MicrovmState.agentOwner !== root.surface) return
              var got = Model.applyAgentReply(MicrovmState.agentForm, createForm.form)
              createForm.setForm(got.form)
              createForm.reasoning = got.reasoning
              if (got.rejected.length > 0) MicrovmState.agentError = "ignored (wrong type): " + got.rejected.join(", ")
              // begin() re-establishes the form's own state and defers
              // focusCurrent itself. It clears attempted, so that is set back
              // afterwards: the agent's proposal should show its errors
              // immediately rather than waiting for the user to touch a field.
              createForm.begin()
              // To the name: Enter there creates, so it waits a moment first.
              createForm.fieldIndex = Model.fieldIndexOf(createForm.fields, "name")
              createForm.filledAt = Date.now()
              createForm.attempted = true
            }
          }
        }

        // The review: what a permanent VM's line will be, and what runs.
        FocusScope {
          id: review
          visible: root.mode === "review"
          anchors.fill: parent
          // Natural, never capped: capping it by the body budget loops through bodyNatural.
          implicitHeight: reviewColumn.implicitHeight + reviewFooter.implicitHeight + Style.spacing.md

          Keys.onPressed: function(event) {
            if (event.key === Qt.Key_Escape) { root.backToForm(); event.accepted = true }
            else if (event.key === Qt.Key_Return || event.key === Qt.Key_Enter) { if (!event.isAutoRepeat) root.submitForm(root.reviewForm); event.accepted = true }
            else if (event.key === Qt.Key_J || event.key === Qt.Key_Down) { root.scrollReview(1); event.accepted = true }
            else if (event.key === Qt.Key_K || event.key === Qt.Key_Up) { root.scrollReview(-1); event.accepted = true }
          }

          Flickable {
            id: reviewScroll
            width: parent.width
            height: review.height - reviewFooter.height - Style.spacing.md
            contentHeight: reviewColumn.implicitHeight
            clip: true
            boundsBehavior: Flickable.StopAtBounds

            Column {
              id: reviewColumn
              width: parent.width
              spacing: Style.spacing.md

              Text {
                width: parent.width
                text: root.reviewForm ? Model.formSummary(root.reviewForm) : ""
                textFormat: Text.PlainText
                color: root.foreground
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.body
                font.bold: true
                wrapMode: Text.WrapAnywhere
              }

              Text {
                width: parent.width
                text: "This line goes into ~/.config/nixarchy/apps.nix:"
                textFormat: Text.PlainText
                color: root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WordWrap
              }

              Text {
                width: parent.width
                text: root.reviewForm ? Model.optPath(root.reviewForm.name) + " = " + root.reviewSnippet + ";" : ""
                textFormat: Text.PlainText
                color: root.foreground
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WrapAnywhere
              }

              Text {
                width: parent.width
                readonly property string blocked: root.reviewForm ? Model.permanentBlocked(root.reviewForm, MicrovmState.featureState) : ""
                text: blocked !== "" ? blocked
                  : "Runs:\n" + Model.reviewCommandLines(root.reviewArgvs, root.reviewSnippet).join("\n")
                textFormat: Text.PlainText
                color: blocked !== "" ? Commons.Color.urgent : root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                // A command is one unbroken string; wrapping it anywhere is
                // better than hiding its tail, which is what truncation did.
                wrapMode: Text.WrapAnywhere
              }

              Repeater {
                model: root.reviewForm ? Model.rwShares(root.reviewForm) : []

                Row {
                  width: reviewColumn.width
                  spacing: Style.spacing.md

                  Text {
                    id: rwGlyph
                    text: Model.Glyph.alert
                    textFormat: Text.PlainText
                    color: Commons.Color.urgent
                    font.family: root.fontFamily
                    font.pixelSize: root.fontSize.iconSmall
                  }

                  Text {
                    width: parent.width - rwGlyph.width - Style.spacing.md
                    text: String(modelData).slice(0, -3) + ": the guest can change these host files"
                    textFormat: Text.PlainText
                    color: Commons.Color.urgent
                    font.family: root.fontFamily
                    font.pixelSize: root.fontSize.caption
                    wrapMode: Text.WrapAnywhere
                  }
                }
              }

              Text {
                width: parent.width
                text: "Nothing is built yet. Apply (a) rebuilds the whole system from apps.nix, services.nix and advanced.nix, not only this line. To add modules beyond an SSH key, edit the line in apps.nix afterwards."
                textFormat: Text.PlainText
                color: root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WordWrap
              }
            }
          }

          StepBar {
            id: reviewFooter
            anchors.bottom: parent.bottom
            width: parent.width
            foreground: root.foreground
            dim: root.dim
            fontFamily: root.fontFamily
            fontSize: root.fontSize.caption
            widestHint: "enter write it   esc back to the form   ↓ more"
            hint: "enter write it   esc back to the form"
              + (reviewScroll.contentY + reviewScroll.height < reviewScroll.contentHeight ? "   ↓ more" : "")
            actions: [{ text: "Back", run: function() { root.backToForm() } },
                      { text: "Write it", enabled: root.reviewArgvs.length > 0, run: function() { root.submitForm(root.reviewForm) } }]
          }
        }

        FocusScope {
          id: forwardingPane
          visible: root.mode === "forwarding"
          anchors.fill: parent
          implicitHeight: forwardingOptions.implicitHeight

          Column {
            id: forwardingOptions
            width: parent.width
            spacing: Style.spacing.sm

            Text {
              width: parent.width
              text: root.forwardingRow ? "Signing agents for " + root.forwardingRow.name : "VM unavailable"
              textFormat: Text.PlainText
              color: root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.body
              font.bold: true
              elide: Text.ElideRight
            }

            Text {
              width: parent.width
              text: "Selected signing agents are available to this guest until it stops."
              textFormat: Text.PlainText
              color: root.dim
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              wrapMode: Text.WordWrap
            }

            CheckBox {
              id: sshLane
              visible: root.features.forwarding.indexOf("ssh") !== -1
              text: "SSH agent"
              palette.windowText: root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              // Catch navigation before the controls apply their own key handling.
              Keys.forwardTo: [keyRoot]
            }

            CheckBox {
              id: gpgLane
              visible: root.features.forwarding.indexOf("gpg") !== -1
              text: "GPG agent"
              palette.windowText: root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              Keys.forwardTo: [keyRoot]
            }

            Row {
              spacing: Style.spacing.sm
              Button {
                id: forwardingStart
                text: "Start"
                enabled: !!root.forwardingAction && root.forwardingAction.enabled
                  && ((sshLane.visible && sshLane.checked) || (gpgLane.visible && gpgLane.checked))
                foreground: root.foreground
                fontFamily: root.fontFamily
                fontSize: root.fontSize.caption
                focusable: true
                Keys.forwardTo: [keyRoot]
                onClicked: root.submitForwarding()
              }
              Button {
                id: forwardingCancel
                text: "Cancel"
                foreground: root.foreground
                fontFamily: root.fontFamily
                fontSize: root.fontSize.caption
                focusable: true
                Keys.forwardTo: [keyRoot]
                onClicked: root.setMode("list")
              }
            }
          }
        }

        // Secrets of one disposable VM: names only, and a pointer to import.
        FocusScope {
          id: secretsPane
          visible: root.mode === "secrets"
          anchors.fill: parent
          implicitHeight: secretsColumn.implicitHeight + secretsFooter.implicitHeight + Style.spacing.md

          Column {
            id: secretsColumn
            width: parent.width
            spacing: Style.spacing.sm

            Text {
              width: parent.width
              text: root.secretsRow ? "Secrets of " + root.secretsRow.name : ""
              textFormat: Text.PlainText
              color: root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.body
              font.bold: true
              elide: Text.ElideRight
            }

            Text {
              width: parent.width
              text: (root.secretsRow && root.secretsRow.secrets && root.secretsRow.secrets.length
                ? "Set: " + Array.prototype.join.call(root.secretsRow.secrets, ", ") : "None set")
                + ". Values never pass through this plugin; a change applies at the next start."
              textFormat: Text.PlainText
              color: root.dim
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              wrapMode: Text.WordWrap
            }

            Item {
              id: secretSourceItem
              width: parent.width
              height: sourceRow.implicitHeight
              Keys.onPressed: function(event) {
                if (root.secretsNav(event, secretSourceItem)) { event.accepted = true; return }
                if (event.key === Qt.Key_Space || event.key === Qt.Key_Right) { root.cycleSecretSource(1); event.accepted = true }
                else if (event.key === Qt.Key_Left) { root.cycleSecretSource(-1); event.accepted = true }
                else if (event.text === "C") { root.askClearSecrets(); event.accepted = true }
              }

              Flow {
                id: sourceRow
                width: parent.width
                spacing: Style.spacing.xl

                Text {
                  text: (secretSourceItem.activeFocus ? "› " : "  ") + "Source:"
                  textFormat: Text.PlainText
                  color: secretSourceItem.activeFocus ? Commons.Color.accent : root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: root.fontSize.caption
                }

                Repeater {
                  model: Model.SECRET_SOURCES

                  delegate: Text {
                    required property string modelData
                    readonly property string label: modelData === "op" ? "1Password" : modelData === "agenix" ? "a file" : "typed in a terminal"
                    text: root.secretSource === modelData ? "[" + label + "]" : label
                    textFormat: Text.PlainText
                    color: secretSourceItem.activeFocus ? Commons.Color.accent : root.foreground
                    font.family: root.fontFamily
                    font.pixelSize: root.fontSize.caption

                    MouseArea {
                      anchors.centerIn: parent
                      width: parent.width + Style.spacing.md
                      height: Math.max(parent.height, Style.space(22))
                      cursorShape: Qt.PointingHandCursor
                      onClicked: { root.setSecretSource(parent.modelData); secretSourceItem.forceActiveFocus() }
                    }
                  }
                }
              }
            }

            Text {
              text: "Name"
              textFormat: Text.PlainText
              color: secretName.activeFocus ? root.foreground : root.dim
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
            }

            TextField {
              id: secretName
              width: parent.width
              foreground: root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              placeholderText: "e.g. GH_TOKEN"
              onTextEdited: root.secretProblem = ""
              Keys.onPressed: function(event) { if (root.secretsNav(event, secretName)) event.accepted = true }
            }

            Text {
              visible: root.secretSource !== "typed"
              text: "Reference"
              textFormat: Text.PlainText
              color: secretRef.activeFocus ? root.foreground : root.dim
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
            }

            TextField {
              id: secretRef
              visible: root.secretSource !== "typed"
              width: parent.width
              foreground: root.foreground
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              placeholderText: root.secretSource === "op" ? "op://vault/item/field" : "/run/agenix/name"
              onTextEdited: root.secretProblem = ""
              Keys.onPressed: function(event) { if (root.secretsNav(event, secretRef)) event.accepted = true }
            }

            Text {
              visible: text !== ""
              width: parent.width
              text: root.secretProblem !== "" ? root.secretProblem
                : root.secretSource === "typed" ? "Enter opens a terminal; type the value there." : ""
              textFormat: Text.PlainText
              color: root.secretProblem !== "" ? Commons.Color.urgent : root.dim
              font.family: root.fontFamily
              font.pixelSize: root.fontSize.caption
              wrapMode: Text.WordWrap
            }
          }

          StepBar {
            id: secretsFooter
            anchors.bottom: parent.bottom
            width: parent.width
            foreground: root.foreground
            dim: root.dim
            fontFamily: root.fontFamily
            fontSize: root.fontSize.caption
            hint: "space source   tab next   enter import   C clear all   esc back"
            actions: [{ text: "Clear all", run: function() { root.askClearSecrets() } },
                      { text: "Back", run: function() { root.setMode("list") } },
                      { text: "Import", run: function() { root.submitSecret() } }]
          }
        }

        // This machine and the hosts of the SSH configuration.
        FocusScope {
          id: hostsPane
          visible: root.mode === "hosts"
          anchors.fill: parent
          readonly property int rowHeight: Math.max(Style.space(24), Math.ceil(root.fontSize.body * 2))
          implicitHeight: hostsTitle.implicitHeight + hostsList.count * rowHeight + hostsNote.height + hostsFooter.implicitHeight + Style.spacing.md * 2
          Keys.onPressed: function(event) { root.hostsKey(event) }

          Text {
            id: hostsTitle
            width: parent.width
            text: "Hosts"
            textFormat: Text.PlainText
            color: root.foreground
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.body
            font.bold: true
          }

          ListView {
            id: hostsList
            anchors { top: hostsTitle.bottom; topMargin: Style.spacing.md; left: parent.left; right: parent.right; bottom: hostsNote.top }
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            // A count: a new list must not rebuild a row under the pointer.
            model: MicrovmState.hostRows.length
            currentIndex: root.hostIndex
            highlightMoveDuration: 0

            delegate: CursorSurface {
              id: hostRow
              required property int index
              readonly property var entry: MicrovmState.hostRows[index] || ({ name: "", label: "", on: false, gone: false, shown: false })
              width: ListView.view.width
              height: hostsPane.rowHeight
              hasCursor: index === root.hostIndex
              foreground: root.foreground

              MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: root.showHostAt(hostRow.index)
              }

              Text {
                id: hostMark
                anchors { left: parent.left; leftMargin: Style.spacing.md; verticalCenter: parent.verticalCenter }
                text: hostRow.entry.name === "" ? "●" : hostRow.entry.on ? "■" : "□"
                textFormat: Text.PlainText
                color: hostRow.entry.on ? Commons.Color.accent : root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.body

                MouseArea {
                  anchors.centerIn: parent
                  width: Math.max(parent.width, Style.space(24))
                  height: hostsPane.rowHeight
                  cursorShape: Qt.PointingHandCursor
                  onClicked: if (hostRow.entry.name === "") root.showHostAt(hostRow.index); else root.flipHostAt(hostRow.index)
                }
              }

              Text {
                anchors { left: hostMark.right; leftMargin: Style.spacing.lg; right: hostState.left; rightMargin: Style.spacing.md; verticalCenter: parent.verticalCenter }
                text: hostRow.entry.label
                textFormat: Text.PlainText
                elide: Text.ElideRight
                color: hostRow.entry.gone ? root.dim : root.foreground
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.body
              }

              Text {
                id: hostState
                anchors { right: parent.right; rightMargin: Style.spacing.md; verticalCenter: parent.verticalCenter }
                text: hostRow.entry.shown ? "shown" : hostRow.entry.name === "" ? "" : hostRow.entry.gone && MicrovmState.sshNames !== null ? "not in ~/.ssh/config" : hostRow.entry.on ? "on" : "off"
                textFormat: Text.PlainText
                color: root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
              }
            }
          }

          Text {
            id: hostsNote
            anchors { left: parent.left; right: parent.right; bottom: hostsFooter.top; bottomMargin: Style.spacing.md }
            readonly property string problem: root.hostNotice || MicrovmState.hostsProblem
            text: problem !== "" ? problem
              : MicrovmState.sshNames === null ? "Reading ~/.ssh/config…"
              : MicrovmState.sshNames.length === 0 ? "No hosts in ~/.ssh/config. Add one there and it can be turned on here."
              : "Names from ~/.ssh/config. Only a host that is on, and shown, is contacted. Its disposable VMs can be changed, permanent ones only looked at."
                + (MicrovmState.sshSkipped > 0 ? " Files not read (over 64 KiB, or more than 32): " + MicrovmState.sshSkipped + "." : "")
            textFormat: Text.PlainText
            color: problem !== "" ? Commons.Color.urgent : root.dim
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.caption
            wrapMode: Text.WordWrap
          }

          StepBar {
            id: hostsFooter
            anchors.bottom: parent.bottom
            width: parent.width
            foreground: root.foreground
            dim: root.dim
            fontFamily: root.fontFamily
            fontSize: root.fontSize.caption
            hint: "enter show   space on/off   esc back"
            actions: [{ text: "Back", run: function() { root.setMode("list") } }]
          }
        }

        LogView {
          id: logView
          visible: root.mode === "log"
          anchors.fill: parent
          lines: MicrovmState.log
          title: root.logTitle
          running: MicrovmState.streaming
          exitCode: MicrovmState.streamExit
          foreground: root.foreground
          dim: root.dim
          fontFamily: root.fontFamily
          fontSize: root.fontSize
          onBackRequested: root.setMode("list")
        }

        VmList {
          id: list
          visible: root.mode === "list"
          anchors.fill: parent
          rows: root.rows
          features: root.features
          pendingKey: MicrovmState.opHost === root.remoteHost ? MicrovmState.pendingKey : ""   // not a namesake elsewhere
          pendingVerb: MicrovmState.pendingVerb
          cursorIndex: root.cursorIndex
          cursorActive: root.cursorActive
          cursorFromKeyboard: root.cursorFromKeyboard
          foreground: root.foreground
          dim: root.dim
          fontFamily: root.fontFamily
          fontSize: root.fontSize
          cards: root.view === "overview"
          large: root.large
          stats: root.remoteHost !== "" ? ({}) : MicrovmState.stats
          history: root.remoteHost !== "" ? ({}) : MicrovmState.history

          onActionRequested: function(key, verb) { root.dispatch(key, verb) }
          onCursorRequested: function(key) { root.setCursor(key) }
        }

        Column {
          id: emptyState
          visible: root.mode === "list" && root.rows.length === 0
          anchors.fill: parent
          spacing: Style.spacing.sm
          topPadding: Style.spacing.lg
          bottomPadding: Style.spacing.lg

          Text {
            horizontalAlignment: Text.AlignHCenter
            width: parent.width
            text: Model.emptyText(root.emptyInputs)
            textFormat: Text.PlainText
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.body
            wrapMode: Text.WordWrap
          }

          Text {
            visible: Model.startHere(root.emptyInputs) && MicrovmState.presets.length > 0
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: Model.presetLine(MicrovmState.presets)
            textFormat: Text.PlainText
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.caption
            wrapMode: Text.WordWrap
          }

          Text {
            visible: Model.startHere(root.emptyInputs) && text !== ""
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            text: Model.presetNote(MicrovmState.presetErrors, MicrovmState.presets.length, MicrovmState.presetMore)
            textFormat: Text.PlainText
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.caption
            wrapMode: Text.WordWrap
          }
        }
      }

      // The highlighted VM's keys. Its height follows the width alone, so the
      // list stays still while the highlight moves. Outside the footer block, so that
      // leaving it out on a short screen changes no natural height.
      Text {
        id: rowKeys
        readonly property bool wanted: root.mode === "list" && root.rows.length > 0 && root.listActions.create
        readonly property int lines: width >= legendMetrics.width * 1.05 ? 1 : 2
        anchors { bottom: footerBlock.top; bottomMargin: Style.spacing.md; left: parent.left; right: parent.right }
        height: lines * Math.ceil(root.fontSize.caption * 1.5)
        visible: wanted && root.legendFits
        text: Model.rowLegend(root.cursorRow, root.features, { active: root.cursorActive, presetArmed: root.presetArmed })
        textFormat: Text.PlainText
        color: root.dim
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.caption
        wrapMode: Text.WordWrap
        maximumLineCount: lines
        elide: Text.ElideRight

        TextMetrics {
          id: legendMetrics
          font: rowKeys.font
          text: Model.WIDEST_ROW_LEGEND
        }
      }

      Column {
        id: footerBlock
        anchors { bottom: parent.bottom; left: parent.left; right: parent.right }
        spacing: Style.spacing.md

        // ------------------------------------------------------------ footer
        //
        // nixarchy-pkg's shape: a hairline, then one line for whatever went
        // wrong or is running, then counts on the left and keys on the right.
        Rectangle {
          width: parent.width
          height: Math.max(1, Style.space(1))
          color: root.dim
          opacity: 0.25
        }

        Item {
          width: parent.width
          visible: MicrovmState.lastError !== ""
          implicitHeight: visible ? Math.max(errorText.implicitHeight, errorDismiss.height) : 0
          height: implicitHeight

          Text {
            id: errorGlyph
            anchors.left: parent.left
            anchors.top: parent.top
            text: Model.Glyph.alert
            textFormat: Text.PlainText
            color: Commons.Color.urgent
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.iconSmall
          }

          Text {
            id: errorText
            anchors.left: errorGlyph.right
            anchors.leftMargin: Style.spacing.md
            anchors.right: errorDismiss.left
            anchors.rightMargin: Style.spacing.md
            anchors.top: parent.top
            text: MicrovmState.lastError
            textFormat: Text.PlainText
            color: Commons.Color.urgent
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.caption
            wrapMode: Text.WordWrap
          }

          PanelActionButton {
            id: errorDismiss
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.topMargin: -Style.spacing.xs
            iconText: Model.Glyph.close
            tooltipText: "Dismiss"
            foreground: root.foreground
            fontFamily: root.fontFamily
            fontSize: root.fontSize.iconSmall
            size: Style.space(20)
            onClicked: MicrovmState.lastError = ""
          }
        }

        Text {
          width: parent.width
          visible: root.mode === "list" && (MicrovmState.remote ? MicrovmState.remote.stale : MicrovmState.staleKeys.length > 0)
          text: Model.Glyph.alert + "  " + (MicrovmState.remote ? Model.remoteStaleText(MicrovmState.remote.problem) : Model.staleText(MicrovmState.staleKeys))
          textFormat: Text.PlainText
          color: root.foreground
          font.family: root.fontFamily
          font.pixelSize: root.fontSize.caption
          wrapMode: Text.WordWrap
        }

        // The stream, a queued apply, or why a key is
        // missing for the row under the cursor. One line, the first that
        // has something to say.
        Text {
          width: parent.width
          // One line is kept even when empty, so moving the highlight past a row
          // with a reason does not resize the card.
          height: Math.max(implicitHeight, Math.ceil(root.fontSize.caption * 1.5))
          visible: MicrovmState.lastError === "" && root.mode === "list" && (text !== "" || root.rows.length > 0)
          text: Model.footerLine({
            // The list itself says how a host's login is going.
            upstreamOk: root.features.upstreamOk || (!!MicrovmState.remote && !root.features.upstreamError), upstreamError: root.features.upstreamError,
            presetArmed: root.presetArmed, agentNotice: root.agentNotice,
            streaming: MicrovmState.streaming, streamTitle: root.logTitle, streamExit: MicrovmState.streamExit,
            hint: root.hintText, rowPending: root.remoteHost === "" && !!root.cursorRow && root.cursorRow.pending, apply: root.listActions.apply })
          textFormat: Text.PlainText
          color: MicrovmState.streaming || root.listActions.apply ? Commons.Color.accent : root.dim
          font.family: root.fontFamily
          font.pixelSize: root.fontSize.caption
          wrapMode: Text.WordWrap
        }

        Item {
          width: parent.width
          implicitHeight: countsText.implicitHeight
          height: implicitHeight

          Text {
            id: countsText
            anchors.left: parent.left
            anchors.right: keysText.left
            anchors.rightMargin: Style.spacing.md
            elide: Text.ElideRight
            text: Model.footerText(MicrovmState.viewAllRows, root.hiddenCount)
            textFormat: Text.PlainText
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.caption
          }

          // The mouse's way to the same escape the X key offers. Appears only
          // with the offer, so the footer is unchanged until something looks
          // stuck.
          PanelActionButton {
            id: abandonButton
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
            visible: MicrovmState.canGiveUp
            iconText: Model.Glyph.stop
            tooltipText: "Give up on " + MicrovmState.pendingVerb + "  (X)"
            foreground: root.foreground
            fontFamily: root.fontFamily
            onClicked: MicrovmState.abandon()
          }

          Text {
            id: keysText
            anchors.right: abandonButton.visible ? abandonButton.left : parent.right
            anchors.rightMargin: abandonButton.visible ? Style.spacing.sm : 0
            // Give way before countsText, which already elides.
            width: Math.min(implicitWidth, parent.width / 2)
            elide: Text.ElideRight
            text: MicrovmState.mutating && !MicrovmState.streaming
              ? Model.workingText({ verb: MicrovmState.pendingVerb,
                                    key: Model.pendingName(MicrovmState.pendingKey) + Model.hostTail(MicrovmState.opHost, root.remoteHost),
                                    escapable: MicrovmState.canGiveUp })
              : ""
            textFormat: Text.PlainText
            color: root.dim
            font.family: root.fontFamily
            font.pixelSize: root.fontSize.caption
          }
        }

        // The general keys, as buttons. The form, review and log have their own.
        Flow {
          x: -Style.spacing.sm   // the first label under the text above
          width: parent.width + Style.spacing.sm
          visible: root.mode === "list"
          spacing: Style.spacing.xs

          Repeater {
            // A count: every poll makes a new list, and rebuilding the buttons
            // under the pointer would lose a click.
            model: root.footerKeys.length

            delegate: Button {
              required property int index
              readonly property var entry: root.footerKeys[index] || ({ key: "", label: "" })
              width: Math.min(implicitWidth, parent ? parent.width : implicitWidth)
              text: entry.key + " " + entry.label
              foreground: root.dim
              fontFamily: root.fontFamily
              fontSize: root.fontSize.caption
              horizontalPadding: Style.spacing.sm
              verticalPadding: Style.spacing.xxs
              onClicked: root.footerKey(entry.key)
            }
          }
        }
      }
    }

    ShortcutSheet {
      id: helpSheet
      anchors.fill: parent
      z: 5
      opened: root.helpOpen
      foreground: root.foreground
      dim: root.dim
      background: Commons.Color.popups.background
      fontFamily: root.fontFamily
          fontSize: root.fontSize
      onDismissed: function(byEnter) {
        if (byEnter) root.swallowEnter = true
        root.helpOpen = false
      }
    }

    ConfirmDialog {
      id: confirmDialog
      anchors.fill: parent
      z: 10
      opened: root.confirmOpen
      message: root.confirmMessage
      confirmText: root.confirmLabel
      background: Commons.Color.popups.background
      foreground: root.foreground
      fontFamily: root.fontFamily
      onCanceled: root.forceAsking ? root.declineForce() : root.closeConfirm()
      // A click, or Enter after a hover moved the selection, never forces a stop.
      onConfirmed: if (!root.forceAsking) root.confirmAccepted()
    }
  }
}
