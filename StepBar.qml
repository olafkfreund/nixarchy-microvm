import QtQuick
import qs.Ui
import qs.Commons
import qs.Commons as Commons

// The bottom line of a form, review, secrets or log pane: what the keys do, and
// a button for each step. A button calls what its key calls. They are not
// focusable, so Tab moves through the fields only and typing stays where it was.
Item {
  id: root

  property string hint: ""
  // The longest text hint can take: the layout follows it, so it holds still
  // while the hint changes.
  property string widestHint: hint
  property var actions: []   // [{text, enabled, run}]

  property color foreground: Commons.Color.foreground
  property color dim: foreground
  property string fontFamily: Style.font.family
  property int fontSize: Style.font.caption

  // Width and implicit sizes only: the panes add this to their natural height.
  readonly property bool oneLine: hintMetrics.width + Style.spacing.lg + buttons.implicitWidth <= width
  implicitHeight: oneLine ? Math.max(hintText.implicitHeight, buttons.implicitHeight)
    : hintText.implicitHeight + Style.spacing.xs + buttons.implicitHeight
  height: implicitHeight

  TextMetrics {
    id: hintMetrics
    font: hintText.font
    text: root.widestHint
  }

  Text {
    id: hintText
    y: root.oneLine ? Math.round((root.height - implicitHeight) / 2) : 0
    width: root.oneLine ? root.width - buttons.width - Style.spacing.lg : root.width
    text: root.hint
    textFormat: Text.PlainText
    color: root.dim
    font.family: root.fontFamily
    font.pixelSize: root.fontSize
    elide: Text.ElideRight
  }

  Row {
    id: buttons
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    spacing: Style.spacing.sm

    Repeater {
      // A count, so a new list does not rebuild the button being clicked.
      model: root.actions.length

      delegate: Button {
        required property int index
        readonly property var entry: root.actions[index] || ({ text: "", enabled: false })
        text: entry.text
        enabled: entry.enabled !== false
        bordered: true
        foreground: enabled ? root.foreground : root.dim
        fontFamily: root.fontFamily
        fontSize: root.fontSize
        horizontalPadding: Style.spacing.md
        verticalPadding: Style.spacing.xxs
        onClicked: entry.run()
      }
    }
  }
}
