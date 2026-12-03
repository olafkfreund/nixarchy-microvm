import QtQuick
import Quickshell
import Quickshell.Io
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "Model.js" as Model

// The bar widget: a glyph that keeps an eye on your VMs, and a keyboard popup
// under it. The data lives in the MicrovmState singleton, shared with the
// menu (Menu.qml).
Panel {
  id: root

  moduleName: "nixarchy.microvm"
  ipcTarget: "nixarchy.microvm.bar"
  manageIpc: false

  readonly property int refreshIntervalSec: Math.max(5, Number(setting("refreshIntervalSec", 30)))
  readonly property bool showStopped: setting("showStopped", true) === true
  readonly property bool hideWhenEmpty: setting("hideWhenEmpty", false) === true
  readonly property bool aiAssist: setting("aiAssist", true) === true
  readonly property bool overviewByDefault: setting("overviewByDefault", false) === true
  readonly property bool notify: setting("notify", true) === true
  readonly property bool showCount: setting("showCount", true) === true

  readonly property color foreground: bar ? bar.foreground : Commons.Color.foreground
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family

  function pushSettings() {
    MicrovmState.settings = {
      refreshIntervalSec: root.refreshIntervalSec,
      showStopped: root.showStopped,
      hideWhenEmpty: root.hideWhenEmpty,
      aiAssist: root.aiAssist,
      overviewByDefault: root.overviewByDefault,
      notify: root.notify,
      showCount: root.showCount
    }
  }

  onRefreshIntervalSecChanged: pushSettings()
  onShowStoppedChanged: pushSettings()
  onHideWhenEmptyChanged: pushSettings()
  onAiAssistChanged: pushSettings()
  onOverviewByDefaultChanged: pushSettings()
  onNotifyChanged: pushSettings()
  onShowCountChanged: pushSettings()

  Component.onCompleted: {
    pushSettings()
    MicrovmState.acquire("bar")
  }
  Component.onDestruction: {
    MicrovmState.release("bar")
    if (root.opened) MicrovmState.release("view")
  }

  onOpenedChanged: {
    if (opened) {
      MicrovmState.acquire("view")
      view.reset()
    } else {
      MicrovmState.release("view")
      view.dismiss()
    }
  }

  IpcHandler {
    target: root.ipcTarget

    function open(): void { root.open() }
    function close(): void { root.close() }
    function show(): void { root.open() }
    function hide(): void { root.close() }
    function toggle(): void { root.toggle() }
    function refresh(): void { MicrovmState.refresh() }
    function create(): void {
      root.open()
      view.openForm("disposable", "name")
    }
    function status(): string { return MicrovmState.statusJson() }
  }

  // ------------------------------------------------------------------- bar

  readonly property string glyphText: Model.glyphLabel({
    running: MicrovmState.counts.running,
    pending: MicrovmState.counts.pending > 0 || MicrovmState.featureState.serviceQueued === true,
    streaming: MicrovmState.streaming,
    showCount: root.showCount
  })

  TextMetrics {
    id: labelMetrics
    text: root.glyphText
    font.family: root.fontFamily
    font.pixelSize: Style.bar.iconFont
  }

  // BarIconButton fixes its width to the slot; the label is drawn beside the glyph.
  implicitWidth: button.visible ? button.implicitWidth + (root.glyphText !== "" ? labelMetrics.advanceWidth + Style.space(4) : 0) : 0
  implicitHeight: button.implicitHeight

  BarIconButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: Model.Glyph.vm
    labelText: root.glyphText
    visible: !root.hideWhenEmpty || MicrovmState.counts.total > 0
    dimmed: MicrovmState.counts.running === 0
    active: MicrovmState.counts.running > 0 || MicrovmState.mutating
    useActiveColor: true
    activeColor: MicrovmState.counts.failing > 0 ? Commons.Color.urgent : Commons.Color.accent
    tooltipText: "MicroVMs · " + Model.summaryText(MicrovmState.allRows, MicrovmState.reachable, MicrovmState.listError, MicrovmState.upstreamError)

    onPressed: function(b) {
      if (b === Qt.MiddleButton) MicrovmState.refresh()
      else root.toggle()
    }
  }

  // ----------------------------------------------------------------- panel

  KeyboardPanel {
    id: panel
    anchorItem: button
    owner: root
    bar: root.bar
    open: root.opened
    focusTarget: view.keyTarget
    // A fraction of what this screen offers, floored and capped in Style.space
    // units so the desktop text size still moves it. fittedContentWidth's cap
    // argument has always existed and was never passed.
    contentWidth: panel.fittedContentWidth(
      Model.cardWidth(panel.availableCardWidth, 0.30, Style.space(380), Style.space(620)),
      Style.space(620))
    contentHeight: panel.fittedContentHeight(view.implicitHeight)

    MicrovmView {
      id: view
      anchors.fill: parent
      surface: "bar"
      opened: root.opened
      foreground: root.foreground
      fontFamily: root.fontFamily
      onCloseRequested: root.close()
      onSwitchPanelRequested: function(direction) { root.switchPanel(direction) }
    }
  }
}
