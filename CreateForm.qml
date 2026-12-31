import QtQuick
import QtQuick.Controls
import qs.Ui
import qs.Commons
import qs.Commons as Commons
import "Model.js" as Model

// The create and edit form, both kinds. Keyboard only, the way nixarchy-pkg's
// OptionForm works: this scope owns the keyboard while it is open.
//
// Navigation is one function, navKey(), which every field forwards to. A text
// field keeps every printable key for itself (j and k included); Tab, the
// arrows, Enter and Esc mean the same thing everywhere.
//
// No Popup anywhere: the template and key pickers are inline lists under
// their field. That is a choice about behaviour, not a workaround -- an inline
// list scrolls with the form, keeps the keyboard model uniform, and cannot be
// clipped by a surface it does not know about.
FocusScope {
  id: root

  property var rows: []
  property var templates: []
  property var sshKeys: []
  // MicrovmState.featureState: decides whether the describe field exists.
  property var features: ({})
  property string hostHome: ""
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family
  property var fontSize: ({ caption: Style.font.caption, body: Style.font.body, display: Style.font.display, iconSmall: Style.font.iconSmall, icon: Style.font.icon })
  property color dim: foreground   // the view computes it (Model.secondaryText)

  // A disposable form is created straight away; a permanent one goes to the
  // review first, which is the view's to draw.
  signal submitted(var form)
  signal reviewRequested(var form)
  signal canceled()
  // Enter on the describe field.
  signal describeRequested(string text)
  signal cancelAgentRequested()

  // ------------------------------------------------------------------ state

  property var form: Model.emptyForm("disposable")
  property int fieldIndex: 0
  // Errors show once a field has been left, or after Enter was tried.
  property var touched: ({})
  property bool attempted: false
  // -1: the field itself; 0..n: a row of the inline list under it.
  property int listIndex: -1
  // Bumped whenever the form is replaced from outside (an edit, the agent):
  // every text field rebinds its text from the form, so what is shown is
  // what is validated and what is written.
  property int formVersion: 0
  // The Name this form filled in itself (quick create); "" once the user, an
  // agent reply, a preset or a permanent kind owns the name.
  property string suggested: ""
  // What the agent said, drawn under the describe field.
  property string reasoning: ""
  property bool thinking: false
  // The help sheet is over the form and holds the keyboard: an agent reply that
  // lands now must not take it back. The view restores the focus on close.
  property bool covered: false
  property string agentError: ""
  // The agent owner id MicrovmView uses, so pickPreset frees the same one.
  property string surface: ""
  // The other host this form makes a VM on; "" for this machine.
  property string host: ""
  // Snapshots taken in start(): a read landing mid-form changes nothing.
  property var presets: []
  property var presetErrors: []
  property int presetMore: 0

  readonly property var fields: Model.visibleFields(form, Object.assign({}, features, { presets: root.presets.length, presetErrors: root.presetErrors.length }))
  // The field set can shrink under the user -- an agent reply that switches
  // kind drops six fields -- which left fieldIndex past the end, current null,
  // the hint blank and space dead until Tab. Not through moveFieldTo: a field
  // set changing underneath is not the user leaving a field, so nothing is
  // marked touched.
  onFieldsChanged: {
    var at = Model.clampCursor(root.fieldIndex, root.fields.length)
    if (at !== root.fieldIndex) { root.fieldIndex = at; Qt.callLater(root.focusCurrent) }
  }
  readonly property var current: fieldIndex >= 0 && fieldIndex < fields.length ? fields[fieldIndex] : null
  readonly property var check: Model.validateForm(form, rows, templates, hostHome, MicrovmState.vmStateDir, features)
  // A new permanent VM on a services.nix without the microvm row (#6).
  readonly property string blocked: Model.permanentBlocked(form, features)
  readonly property var templateChoices: Model.templatesMatching(templates, form.template, form.kind).slice(0, 6)
  readonly property string hiddenError: Model.hiddenFieldError(root.fields, root.check.errors)
  readonly property var keyChoices: Model.keysMatching(sshKeys, form.sshKey).slice(0, 6)
  readonly property string submitWord: form.kind === "permanent" ? "Review" : (form.editing ? "Save" : "Create")
  // When an agent's reply was filled in; Enter waits a moment after it.
  property double filledAt: 0
  // The VM a duplicate was started from, for the heading.
  property string likeName: ""
  readonly property string title: form.editing ? "Edit " + form.name : "New VM" + (host ? " on " + host : "") + (likeName ? ", like " + likeName : "")

  // The fixed parts, and then whatever the fields need. formColumn is no longer
  // read for a natural height: it is anchors.fill, so reading it would be
  // reading the height we were given.
  readonly property int formChrome: headerRow.implicitHeight + hints.implicitHeight
    + formColumn.spacing * 2
  implicitHeight: formChrome + fieldsColumn.implicitHeight

  // Called every time the form opens: a clean form, cursor on the first field.
  function start(kind, field) {
    var f = root.host !== "" ? Model.remoteForm(root.features) : Model.emptyForm(kind)
    // A new disposable create only: not i (describe), not a permanent VM.
    var suggestion = kind === "disposable" && field !== "describe" ? Model.suggestName(f.template, root.rows) : ""
    f.name = suggestion || f.name
    root.setForm(f)
    root.likeName = ""
    root.suggested = suggestion
    root.reasoning = ""
    root.presets = Array.prototype.slice.call(MicrovmState.presets)
    root.presetErrors = Array.prototype.slice.call(MicrovmState.presetErrors)
    root.presetMore = MicrovmState.presetMore
    root.begin()
    // After begin(), which resets the cursor to 0.
    root.fieldIndex = Model.fieldIndexOf(root.fields, field)
  }

  function startEdit(row) { root.startFrom(Model.formFromRow(row), "") }

  // d: a new VM with the row's settings, cursor on the name.
  function startDuplicate(row) {
    root.startFrom(Model.duplicateForm(row, root.rows), row.name)
    root.fieldIndex = Model.fieldIndexOf(root.fields, "name")
  }

  function startFrom(form, likeName) {
    root.setForm(form)
    root.likeName = likeName
    root.reasoning = ""
    root.presets = []
    root.presetErrors = []
    root.presetMore = 0
    root.begin()
  }

  function begin() {
    root.touched = ({})
    root.attempted = false
    root.listIndex = -1
    root.filledAt = 0
    root.fieldIndex = 0
    Qt.callLater(root.focusCurrent)
  }

  // A pick replaces everything typed so far.
  function pickPreset(i) {
    var p = root.presets[i]
    if (!p) return
    MicrovmState.resetAgent(root.surface)
    root.setForm(Model.presetForm(p))
    root.reasoning = ""
    root.begin()
    root.fieldIndex = Model.fieldIndexOf(root.fields, "name")
    root.touched = Model.presetTouched(p.reply)
    root.attempted = false
  }

  // The whole form at once (open, edit, or the agent's proposal).
  function setForm(next) {
    root.suggested = ""
    root.form = next
    root.formVersion += 1
  }

  function setValue(key, value) {
    if (key === "startNow" && value === true && Model.startBlocked(root.features)) return   // its hint says why
    var next = Object.assign({}, root.form)
    next[key] = value
    if (key === "kind" && value === "permanent") root.suggested = ""
    // Follow only a complete, known template: a cleared or half-typed one keeps
    // the current name and its ownership, and redraws nothing.
    if (key === "template" && root.suggested !== "" && Model.isTemplate(value, root.templates, next.kind)) {
      var followed = Model.followSuggestion(next, root.suggested, root.rows)
      if (followed !== "" && followed !== next.name) {
        next.name = followed
        root.suggested = followed
        root.form = next
        // The Name input copies from the form only on a version bump.
        root.formVersion += 1
        return
      }
    }
    root.form = next
  }

  function showError(key) {
    return (root.attempted || root.touched[key] === true) && root.check.errors[key] ? root.check.errors[key] : ""
  }

  // Not root.forceActiveFocus() for a switch row: on a FocusScope that hands
  // focus back to the child that had it last, which is the text field just
  // left, and the next space would be typed into it. The sink holds the
  // keyboard instead; its keys bubble up to the handler below.
  function focusCurrent() {
    if (root.covered) return
    var item = fieldRepeater.itemAt(root.fieldIndex)
    if (item && item.takesText) item.takeFocus()
    else keySink.forceActiveFocus()
    if (item) flick.ensureVisible(item)
  }

  // The one writer for user navigation. Everything that moves the selection --
  // a key, a click -- goes through here, so leaving a field always marks it
  // touched and always closes an open picker. Lifecycle writes (begin, submit,
  // focus sync, the clamp below) are the documented exceptions.
  function moveFieldTo(index) {
    if (root.current) {
      var t = Object.assign({}, root.touched)
      t[root.current.key] = true
      root.touched = t
    }
    root.listIndex = -1
    root.fieldIndex = Model.clampCursor(index, root.fields.length)
    Qt.callLater(root.focusCurrent)
  }

  function moveField(delta) {
    root.moveFieldTo(root.fieldIndex + delta)
  }

  function activate() {
    var f = root.current
    if (!f) return
    if (f.widget === "bool") setValue(f.key, !root.form[f.key])
    else if (f.widget === "kind") setValue("kind", root.form.kind === "permanent" ? "disposable" : "permanent")
  }

  function submit() {
    root.attempted = true
    if (!root.check.ok) {
      var e = root.check.errors
      if (!root.form.advanced && (e.sshPort || e.sshKey || e.shares)) root.setValue("advanced", true)
      var at = Model.firstErrorIndex(root.fields, root.check.errors)
      if (at !== -1) root.fieldIndex = at
      Qt.callLater(root.focusCurrent)
      return
    }
    if (root.blocked) {
      for (var i = 0; i < root.fields.length; i++) if (root.fields[i].widget === "kind") root.fieldIndex = i
      Qt.callLater(root.focusCurrent)
      return
    }
    var f = Object.assign({}, root.form)
    if (f.kind === "permanent") root.reviewRequested(f)
    else root.submitted(f)
  }

  function choices() {
    var f = root.current
    if (!f) return []
    if (f.widget === "template") return root.templateChoices
    if (f.widget === "key") return root.keyChoices
    return []
  }

  function pick(index) {
    var list = root.choices()
    if (index < 0 || index >= list.length) return
    var f = root.current
    var value = f.widget === "template" ? list[index].name : list[index].key
    setValue(f.key, value)
    root.listIndex = -1
    var item = fieldRepeater.itemAt(root.fieldIndex)
    if (item && item.takesText) item.setText(value)
  }

  // The one place a navigation key is decided. Returns true when handled.
  function navKey(event) {
    var key = event.key
    var hasList = root.choices().length > 0
    var shift = (event.modifiers & Qt.ShiftModifier) !== 0

    if (key === Qt.Key_Escape) {
      if (root.thinking) root.cancelAgentRequested()
      else if (hasList && root.listIndex >= 0) root.listIndex = -1
      else root.canceled()
      return true
    }
    if (root.current && root.current.widget === "preset") {
      var pi = Model.presetIndex(event.text, root.presets.length)
      if (pi >= 0) { root.pickPreset(pi); return true }
    }
    if (key === Qt.Key_Tab && !shift) { moveField(1); return true }
    if (key === Qt.Key_Backtab || (key === Qt.Key_Tab && shift)) { moveField(-1); return true }
    if (key === Qt.Key_Down) {
      if (hasList && root.listIndex < root.choices().length - 1) { root.listIndex += 1; return true }
      moveField(1)
      return true
    }
    if (key === Qt.Key_Up) {
      if (hasList && root.listIndex >= 0) { root.listIndex -= 1; return true }
      moveField(-1)
      return true
    }
    if (key === Qt.Key_Return || key === Qt.Key_Enter) {
      if (event.isAutoRepeat) return true   // held since it closed the help sheet, say
      if (Model.enterTooSoon(root.filledAt, Date.now())) return true
      if (hasList && root.listIndex >= 0) { pick(root.listIndex); return true }
      if (root.current && root.current.key === "describe") {
        if (!root.thinking) root.describeRequested(String(root.form.describe || ""))
        return true
      }
      submit()
      return true
    }
    return false
  }

  // Keys that reach the scope itself: every row that is not a text field.
  Keys.onPressed: function(event) {
    if (root.navKey(event)) { event.accepted = true; return }
    if (event.key === Qt.Key_Space) { root.activate(); event.accepted = true; return }
    if (event.key === Qt.Key_J) { root.moveField(1); event.accepted = true; return }
    if (event.key === Qt.Key_K) { root.moveField(-1); event.accepted = true; return }
  }

  Item { id: keySink }

  Column {
    id: formColumn
    anchors.fill: parent
    spacing: Style.spacing.md

    Row {
      id: headerRow
      width: parent.width
      spacing: Style.spacing.md

      Text {
        anchors.verticalCenter: parent.verticalCenter
        text: root.form.editing ? Model.Glyph.edit : Model.Glyph.plus
        textFormat: Text.PlainText
        color: Commons.Color.accent
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.iconSmall
      }

      Text {
        anchors.verticalCenter: parent.verticalCenter
        text: root.title
        textFormat: Text.PlainText
        color: root.foreground
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.body
        font.bold: true
      }

      // Why there is no describe field, when there is none.
      Text {
        anchors.verticalCenter: parent.verticalCenter
        visible: root.host === "" && !root.form.editing && !(root.features.agent && root.features.aiAssist !== false)
        text: root.features.aiAssist === false ? "AI assist is off in the widget's settings"
          : "AI assist: needs claude as the default agent (codex is a follow-up)"
        textFormat: Text.PlainText
        color: root.dim
        font.family: root.fontFamily
        font.pixelSize: root.fontSize.caption
        elide: Text.ElideRight
        width: Math.max(0, Math.min(implicitWidth, formColumn.width - Style.space(120)))
      }
    }

    Flickable {
      id: flick
      width: parent.width
      height: Math.max(0, root.height - root.formChrome)
      contentHeight: fieldsColumn.implicitHeight
      clip: true
      boundsBehavior: Flickable.StopAtBounds

      ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

      function ensureVisible(item) {
        var y = item.mapToItem(fieldsColumn, 0, 0).y
        if (y < contentY) contentY = y
        else if (y + item.height > contentY + height) contentY = y + item.height - height
      }

      Column {
        id: fieldsColumn
        width: flick.width - Style.spacing.md
        spacing: Style.spacing.xs

        Repeater {
          id: fieldRepeater
          model: root.fields

          delegate: Item {
            id: fieldItem

            required property var modelData
            required property int index

            readonly property bool isCurrent: index === root.fieldIndex
            readonly property bool takesText: modelData.widget === "text" || modelData.widget === "template" || modelData.widget === "key"
            readonly property bool inert: modelData.key === "describe" && root.thinking
            readonly property string error: root.showError(modelData.key)
            readonly property string warning: root.check.warnings[modelData.key] || ""
            readonly property var listItems: fieldItem.isCurrent ? root.choices() : []
            // Rebind the text whenever the form is replaced from outside.
            readonly property int version: root.formVersion
            onVersionChanged: if (takesText) input.text = String(root.form[modelData.key] || "")

            function takeFocus() { input.forceActiveFocus() }
            function setText(value) { input.text = value }

            width: fieldsColumn.width
            implicitHeight: body.implicitHeight + Style.spacing.sm * 2

            CursorSurface {
              anchors.fill: parent
              hasCursor: fieldItem.isCurrent
              foreground: root.foreground
            }

            MouseArea {
              anchors.fill: parent
              // Selects, and only selects. It used to call activate() too, so
              // clicking the Kind row to look at it flipped the form between
              // disposable and permanent and changed the whole field set.
              // Only space, or a click on the mark itself, changes a value.
              onClicked: root.moveFieldTo(fieldItem.index)
            }

            Column {
              id: body
              anchors.left: parent.left
              anchors.right: parent.right
              anchors.verticalCenter: parent.verticalCenter
              anchors.leftMargin: Style.spacing.lg
              anchors.rightMargin: Style.spacing.lg
              spacing: Style.spacing.xs

              // bool / kind: one line with a state glyph.
              Row {
                visible: !fieldItem.takesText && fieldItem.modelData.widget !== "preset"
                width: parent.width
                spacing: Style.spacing.md

                Text {
                  anchors.verticalCenter: parent.verticalCenter
                  text: fieldItem.modelData.widget === "kind" ? "⇄" : (root.form[fieldItem.modelData.key] === true ? "■" : "□")
                  textFormat: Text.PlainText
                  color: fieldItem.modelData.widget === "bool" && root.form[fieldItem.modelData.key] === true
                    ? Commons.Color.accent : root.dim
                  font.family: root.fontFamily
                  font.pixelSize: root.fontSize.body

                  MouseArea {
                    anchors.centerIn: parent
                    width: Math.max(parent.width, Style.space(22))
                    height: Math.max(parent.height, Style.space(22))
                    cursorShape: Qt.PointingHandCursor
                    onClicked: { root.moveFieldTo(fieldItem.index); root.activate() }
                  }
                }

                Text {
                  anchors.verticalCenter: parent.verticalCenter
                  text: fieldItem.modelData.widget === "kind"
                    ? fieldItem.modelData.label + ":  " + root.form.kind + (root.form.kind === "permanent" ? "   (boots with the host, one line in apps.nix)" : "   (no root, no rebuild)")
                    : fieldItem.modelData.label
                  textFormat: Text.PlainText
                  color: root.foreground
                  font.family: root.fontFamily
                  font.pixelSize: root.fontSize.caption
                  elide: Text.ElideRight
                  width: Math.max(0, Math.min(implicitWidth, body.width - Style.space(24)))
                }
              }

              Text {
                visible: fieldItem.modelData.widget === "preset"
                width: parent.width
                text: fieldItem.modelData.label + (root.form.preset !== "" ? ":  " + root.form.preset : "")
                textFormat: Text.PlainText
                color: root.foreground
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                elide: Text.ElideRight
              }

              Flow {
                visible: fieldItem.modelData.widget === "preset" && root.presets.length > 0
                width: parent.width
                spacing: Style.spacing.xs

                Repeater {
                  model: fieldItem.modelData.widget === "preset" ? root.presets.length : 0

                  delegate: Button {
                    required property int index
                    width: Math.min(implicitWidth, body.width)
                    text: (index + 1) + " " + (root.presets[index] ? root.presets[index].label : "")
                    foreground: root.dim
                    fontFamily: root.fontFamily
                    fontSize: root.fontSize.caption
                    horizontalPadding: Style.spacing.sm
                    verticalPadding: Style.spacing.xxs
                    onClicked: root.pickPreset(index)
                  }
                }
              }

              Text {
                visible: fieldItem.modelData.widget === "preset" && text !== ""
                width: parent.width
                text: Model.presetNote(root.presetErrors, root.presets.length, root.presetMore)
                textFormat: Text.PlainText
                color: root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WordWrap
              }

              Text {
                visible: fieldItem.modelData.widget === "kind" && root.blocked !== ""
                width: parent.width
                text: root.blocked
                textFormat: Text.PlainText
                color: Commons.Color.urgent
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WordWrap
              }

              // text / template / key: a label over a field.
              Text {
                visible: fieldItem.takesText
                text: fieldItem.modelData.label
                textFormat: Text.PlainText
                color: fieldItem.isCurrent ? root.foreground : root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
              }

              TextField {
                id: input
                visible: fieldItem.takesText
                width: parent.width
                // Not disabled: enabling it again would take the focus back
                // from the name once the reply is in.
                readOnly: fieldItem.inert
                foreground: fieldItem.inert ? root.dim : root.foreground
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                placeholderText: fieldItem.modelData.hint || ""
                Component.onCompleted: if (fieldItem.takesText) text = String(root.form[fieldItem.modelData.key] || "")
                onTextEdited: {
                  if (fieldItem.modelData.key === "name") root.suggested = ""
                  root.listIndex = -1
                  root.setValue(fieldItem.modelData.key, text)
                }
                onActiveFocusChanged: {
                  if (!activeFocus) return
                  if (root.fieldIndex !== fieldItem.index) root.moveFieldTo(fieldItem.index)
                  // The first typed key replaces the suggestion.
                  if (fieldItem.modelData.key === "name" && root.suggested !== "" && text === root.suggested) selectAll()
                }
                Keys.onPressed: function(event) {
                  if (root.navKey(event)) event.accepted = true
                }
              }

              // The templates or the keys, filtered by what has been typed.
              Column {
                visible: fieldItem.listItems.length > 0
                width: parent.width
                spacing: 0

                Repeater {
                  model: fieldItem.listItems

                  delegate: Text {
                    required property var modelData
                    required property int index
                    width: parent ? parent.width : 0
                    text: (index === root.listIndex ? "›  " : "   ") +
                      (modelData.name !== undefined ? modelData.name + "   " + modelData.label + " — " + modelData.note
                        : modelData.file + "   " + modelData.key)
                    textFormat: Text.PlainText
                    color: index === root.listIndex ? Commons.Color.accent : root.dim
                    font.family: root.fontFamily
                    font.pixelSize: root.fontSize.caption
                    elide: Text.ElideRight

                    MouseArea {
                      anchors.fill: parent
                      onClicked: root.pick(parent.index)
                    }
                  }
                }
              }

              // Under describe: the agent's state and its reasoning.
              Text {
                visible: fieldItem.modelData.key === "describe" && text !== ""
                width: parent.width
                text: root.thinking ? "asking " + (root.features.agent || "the agent") + "…   esc cancels"
                  : (root.agentError !== "" ? root.agentError : root.reasoning)
                textFormat: Text.PlainText
                color: root.agentError !== "" && !root.thinking ? Commons.Color.urgent : (root.thinking ? Commons.Color.accent : root.dim)
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WordWrap
              }

              Text {
                visible: text !== ""
                width: parent.width
                text: fieldItem.error !== "" ? fieldItem.error
                  : (fieldItem.isCurrent && fieldItem.warning !== "" ? fieldItem.warning
                  : (fieldItem.isCurrent && !fieldItem.takesText ? (fieldItem.modelData.key === "startNow" && Model.startBlocked(root.features)) || fieldItem.modelData.hint || "" : ""))
                textFormat: Text.PlainText
                color: fieldItem.error !== "" ? Commons.Color.urgent : root.dim
                font.family: root.fontFamily
                font.pixelSize: root.fontSize.caption
                wrapMode: Text.WordWrap
              }
            }
          }
        }

        // An error on a field this form does not show would block submit unseen.
        Text {
          visible: root.attempted && root.hiddenError !== ""
          width: parent.width
          text: root.hiddenError
          textFormat: Text.PlainText
          color: Commons.Color.urgent
          font.family: root.fontFamily
          font.pixelSize: root.fontSize.caption
          wrapMode: Text.WordWrap
        }
      }
    }

    StepBar {
      id: hints
      width: parent.width
      foreground: root.foreground
      dim: root.dim
      fontFamily: root.fontFamily
      fontSize: root.fontSize.caption
      widestHint: "tab/↓ next   space toggle   enter review   esc cancel"
      hint: {
        var f = root.current
        var move = "tab/↓ next   "
        var go = "enter " + root.submitWord.toLowerCase()
        if (!f) return ""
        if (f.widget === "preset") return "1-9 pick   tab next   esc cancel"
        if (f.key === "describe") return "enter ask the agent   tab skip   esc cancel"
        if (f.widget === "template" || f.widget === "key") return (root.listIndex >= 0 ? "enter pick   " : "↓ list   ") + "tab next   esc cancel"
        if (f.widget === "bool") return move + "space toggle   " + go + "   esc cancel"
        if (f.widget === "kind") return move + "space flip   esc cancel"
        return move + go + "   esc cancel"
      }
      actions: (root.fields.some(function(f) { return f.key === "describe" }) ? [root.thinking
          ? { text: "Stop asking", run: function() { root.cancelAgentRequested() } }
          : { text: "Ask the agent", enabled: String(root.form.describe || "").trim() !== "",
              run: function() { root.describeRequested(String(root.form.describe)) } }] : [])
        .concat([{ text: "Cancel", run: function() { root.canceled() } },
                 { text: root.submitWord, run: function() { root.submit() } }])
    }
  }
}
