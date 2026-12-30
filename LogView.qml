import QtQuick
import QtQuick.Controls
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "Model.js" as Model

// The output of a detached run (the nix build of the VM), as it arrives. It follows the end until
// you scroll; G or End goes back to following. Esc hides it and the job keeps
// running: `o` brings it back.
FocusScope {
  id: root

  property var lines: []
  property string title: ""
  property bool running: false
  property int exitCode: -1

  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family
  property var fontSize: ({ caption: Style.font.caption, body: Style.font.body, display: Style.font.display, iconSmall: Style.font.iconSmall, icon: Style.font.icon })
  property color dim: foreground   // the view computes it (Model.secondaryText)

  property bool follow: true

  signal backRequested()

  // logChrome and a requested height, not logList.height: reading the list's
  // assigned height here is the back edge that turns the whole graph cyclic,
  // because that height now comes from ours. 340 survives with a new meaning --
  // the height the log asks for when nobody has told it how much it may have,
  // rather than a cap it can never exceed.
  readonly property int logChrome: header.implicitHeight + hint.implicitHeight
    + Style.spacing.md * 2
  implicitHeight: logChrome + Style.space(340)

  function toEnd() {
    root.follow = true
    logList.positionViewAtEnd()
  }

  function scroll(direction) {
    root.follow = false
    var step = Style.space(18) * 3 * direction
    logList.contentY = Math.max(0, Math.min(logList.contentHeight - logList.height, logList.contentY + step))
    if (logList.atYEnd) root.follow = true
  }

  // Every append, even once the 400-line cap keeps the height constant.
  onLinesChanged: if (root.follow) Qt.callLater(function() { logList.positionViewAtEnd() })
  onVisibleChanged: if (visible) toEnd()

  Keys.onPressed: function(event) {
    var key = event.key
    if (key === Qt.Key_Escape) root.backRequested()
    else if (key === Qt.Key_J || key === Qt.Key_Down) root.scroll(1)
    else if (key === Qt.Key_K || key === Qt.Key_Up) root.scroll(-1)
    else if (key === Qt.Key_PageDown) root.scroll(8)
    else if (key === Qt.Key_PageUp) root.scroll(-8)
    else if (key === Qt.Key_G || key === Qt.Key_End) root.toEnd()
    else return
    event.accepted = true
  }

  Column {
    anchors.fill: parent
    spacing: Style.spacing.md

    Row {
      id: header
      width: parent.width
      spacing: Style.spacing.md

      Text {
        anchors.verticalCenter: parent.verticalCenter
        text: Model.Glyph.logs
        textFormat: Text.PlainText
        color: root.running ? Commons.Color.accent : (root.exitCode > 0 ? Commons.Color.urgent : root.dim)
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.iconSmall
      }

      Text {
        anchors.verticalCenter: parent.verticalCenter
        width: Math.max(0, parent.width - Style.space(120))
        text: root.title
        textFormat: Text.PlainText
        color: root.foreground
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.body
        elide: Text.ElideRight
      }

      Text {
        anchors.verticalCenter: parent.verticalCenter
        text: root.running ? "running…" : (root.exitCode === 0 ? "done" : (root.exitCode > 0 ? "failed" : ""))
        textFormat: Text.PlainText
        color: root.running ? Commons.Color.accent : (root.exitCode > 0 ? Commons.Color.urgent : root.dim)
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.caption
      }
    }

    ListView {
      id: logList
      width: parent.width
      height: root.height > 0 ? Math.max(0, root.height - root.logChrome) : Style.space(340)
      clip: true
      boundsBehavior: Flickable.StopAtBounds
      model: root.lines
      onMovementEnded: root.follow = atYEnd

      ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

      delegate: Text {
        required property var modelData
        width: ListView.view.width
        text: modelData
        textFormat: Text.PlainText
        wrapMode: Text.WrapAnywhere
        color: String(modelData).indexOf("── exit") === 0 ? (root.exitCode > 0 ? Commons.Color.urgent : Commons.Color.accent) : root.dim
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.caption
      }
    }

    StepBar {
      id: hint
      width: parent.width
      foreground: root.foreground
      dim: root.dim
      fontFamily: root.fontFamily
      fontSize: root.fontSize.caption
      widestHint: "G follow   j k scroll   esc back (keeps running)"
      hint: (root.follow ? "following   " : "G follow   ") + "j k scroll   esc back" + (root.running ? " (keeps running)" : "")
      actions: [{ text: "Follow", enabled: !root.follow, run: function() { root.toEnd() } },
                { text: "Back", run: function() { root.backRequested() } }]
    }
  }
}
