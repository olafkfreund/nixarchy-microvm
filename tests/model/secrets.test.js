const { test, eq, ok, Model } = require("../harness.js")

// #59, step 5: the plugin passes pointers to nixarchy-vm, never a value.

test("secretImportArgv passes a 1Password reference or an agenix path, nothing else", () => {
  eq(Model.secretImportArgv("t1", "GH_TOKEN", "op", "op://dev/github/token"),
    ["nixarchy-vm", "secret", "import", "t1", "GH_TOKEN", "--op", "op://dev/github/token"])
  eq(Model.secretImportArgv("t1", "NPM", "agenix", "/run/agenix/npm"),
    ["nixarchy-vm", "secret", "import", "t1", "NPM", "--agenix", "/run/agenix/npm"])
  // A value pasted where a reference belongs is refused, never passed on.
  eq(Model.secretImportArgv("t1", "GH_TOKEN", "op", "ghp_abcdef123456"), null)
  eq(Model.secretImportArgv("t1", "GH_TOKEN", "agenix", "ghp_abcdef123456"), null)
  eq(Model.secretImportArgv("t1", "GH_TOKEN", "agenix", "relative/path"), null)
  eq(Model.secretImportArgv("t1", "GH_TOKEN", "op", "op://a b"), null)
  eq(Model.secretImportArgv("t1", "GH_TOKEN", "typed", "x"), null)
  eq(Model.secretImportArgv("t1", "1BAD", "op", "op://a/b/c"), null)
  eq(Model.secretImportArgv("bad name", "OK", "op", "op://a/b/c"), null)
})

test("a typed secret goes to a terminal with --stdin, and clear takes only the VM", () => {
  eq(Model.secretStdinArgv("t1", "DEMO"),
    ["omarchy-launch-tui", "--app-id=org.omarchy.microvm-secret", "nixarchy-vm", "secret", "import", "t1", "DEMO", "--stdin"])
  eq(Model.secretStdinArgv("t1", "no-dash"), null)
  eq(Model.secretClearArgv("t1"), ["nixarchy-vm", "secret", "clear", "t1"])
  eq(Model.secretClearArgv("../x"), null)
})

test("a secret verb's failure shows only the exit code, never the process output", () => {
  const sentinel = "SENTINEL-VALUE-123"
  const why = Model.secretFailure("importing secret", 3)
  eq(why, "secret import failed (exit 3); run nixarchy vm secret import in a terminal to see why")
  ok(why.indexOf(sentinel) === -1)
  eq(Model.secretFailure("clearing secrets", 1), "secret clear failed (exit 1); run nixarchy vm secret clear in a terminal to see why")
  ok(Model.isSecretVerb("importing secret") && Model.isSecretVerb("clearing secrets") && !Model.isSecretVerb("stopping"))
  // The generic path would have shown the sentinel: that is what the secret path replaces.
  ok(Model.processFailure({ verb: "importing secret", code: 1, stdout: "", stderr: "error: " + sentinel }).indexOf(sentinel) !== -1)
})

test("secretSubmitProblem says what is missing", () => {
  eq(Model.secretSubmitProblem("", "op", ""), "Name: a letter or _, then letters, digits and _")
  eq(Model.secretSubmitProblem("A", "typed", ""), "")
  eq(Model.secretSubmitProblem("A", "op", "x"), "Reference: an op://vault/item/field reference")
  eq(Model.secretSubmitProblem("A", "agenix", "x"), "Reference: the absolute path of an agenix file")
  eq(Model.secretSubmitProblem("A", "op", "op://v/i/f"), "")
})

test("t is offered on disposable rows only when nixarchy has secrets", () => {
  const row = Object.assign(Model.baseRow("disposable", "t1"), { runtime: "stopped" })
  const on = { upstreamOk: true, secrets: true }
  const off = { upstreamOk: true, secrets: false }
  ok(Model.actionFor(row, on, "secrets"))
  ok(!Model.actionFor(row, off, "secrets"))
  ok(!Model.actionFor(Object.assign(Model.baseRow("permanent", "p1"), { runtime: "running", ownership: "managed" }), on, "secrets"))
  eq(Model.verbForKey(row, on, "t"), "secrets")
  eq(Model.focusTarget({ mode: "secrets", confirmOpen: false }), "secrets")
})
