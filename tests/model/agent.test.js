const fs = require("fs")
const path = require("path")
const { test, eq, ok, Model, TEMPLATES, LIST_JSON } = require("../harness.js")

const SCHEMA_TEXT = fs.readFileSync(path.join(__dirname, "..", "..", "schema.json"), "utf8")
const SCHEMA = JSON.parse(SCHEMA_TEXT)
const HOME = "/home/user"
const STATE_DIR = HOME + "/.local/state/nixarchy/microvm"
const rows = Model.disposableRows(Model.parseVmList(LIST_JSON))
const reply = { kind: "permanent", name: "py-box", template: "python", memory: 4096, cores: 2, sshPort: 2222, autostart: true,
  shares: [{ source: "~/src", mountPoint: "/mnt/src" }], reasoning: "You asked for SSH, so permanent; python for the toolchain." }
const envelope = (obj) => JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "", structured_output: obj })

test("schema.json is the one copy, strict, and names exactly the form's agent fields", () => {
  eq(SCHEMA.additionalProperties, false)
  // A comparison, not a literal: the nine names were maintained by hand here
  // and in schema.json, so the two could drift. Now there is one copy of the
  // list and neither side is written out twice (#36).
  eq(Object.keys(SCHEMA.properties).sort(), Object.keys(Model.AGENT_FIELDS).sort())
  ok(!("sshKey" in SCHEMA.properties))
  eq(SCHEMA.properties.shares.items.additionalProperties, false)
  ok(!("SCHEMA" in Model))
})

test("agentFor: claude only", () => {
  eq(Model.agentFor("claude"), "claude")
  for (const other of ["codex", "opencode", "gemini", "copilot", "crush", "grok", "antigravity", "pi", "omp", "", undefined, "claude; id"]) eq(Model.agentFor(other), "")
})

test("agentArgv carries the exact no-tools flags, and the prompt as one element", () => {
  const prompt = "a python box with 4 GB; $(id) `id` \"quoted\""
  const argv = Model.agentArgv("claude", SCHEMA_TEXT, prompt)
  eq(argv, ["claude", "-p", "--output-format", "json", "--json-schema", SCHEMA_TEXT, "--restricted", "--strict-mcp-config", "--tools", "", "--no-session-persistence", prompt])
  for (const flag of ["--restricted", "--strict-mcp-config", "--tools", "--no-session-persistence"]) ok(argv.indexOf(flag) !== -1, flag)
  eq(argv[argv.indexOf("--tools") + 1], "")
  eq(Model.agentArgv("codex", SCHEMA_TEXT, prompt), null)
  eq(Model.agentArgv("claude", "", prompt), null)
  eq(Model.agentArgv("claude", SCHEMA_TEXT, ""), null)
  ok(Model.agentArgv("claude", SCHEMA_TEXT, "line one\nline two") !== null)   // the prompt itself has lines
  eq(Model.agentArgv("claude", SCHEMA_TEXT, "a\x00b"), null)
})

test("agentPrompt names every template once and holds the request once, as data", () => {
  const p = Model.agentPrompt("a python box with my ~/src shared", TEMPLATES)
  for (const t of TEMPLATES) {
    eq((p.match(new RegExp("^- " + t.name + " \\(", "mg")) || []).length, 1, t.name)
    ok(p.indexOf(t.note) !== -1)
  }
  eq(p.split("<request>").length, 2)
  ok(p.indexOf("<request>\na python box with my ~/src shared\n</request>") !== -1)
  ok(p.indexOf("never invent a path") !== -1)
})

test("parseAgentReply: the claude envelope, a bare object, prose around JSON, nothing", () => {
  eq(Model.parseAgentReply(envelope(reply)), reply)
  eq(Model.parseAgentReply(JSON.stringify({ type: "result", result: JSON.stringify(reply) })), reply)
  eq(Model.parseAgentReply(JSON.stringify(reply)), reply)
  eq(Model.parseAgentReply("Sure! Here you go:\n" + JSON.stringify(reply) + "\nHope that helps."), reply)
  eq(Model.parseAgentReply(JSON.stringify({ type: "result", result: "I cannot help with that." })), null)
  eq(Model.parseAgentReply(""), null)
  eq(Model.parseAgentReply("[1,2]"), null)
  eq(Model.parseAgentReply("{broken"), null)
})

test("applyAgentReply converts per field, rejects wrong types, drops unknown keys", () => {
  const got = Model.applyAgentReply(reply, Model.emptyForm("disposable"))
  eq(got.rejected, [])
  eq(got.reasoning, reply.reasoning)
  const f = got.form
  eq([f.kind, f.name, f.template, f.memory, f.cores, f.sshPort, f.autostart, f.shares, f.sshKey], ["permanent", "py-box", "python", "4096", "2", "2222", true, "~/src:/mnt/src", ""])
  const wrong = Model.applyAgentReply({ kind: "vm", name: 12, template: ["x"], memory: "4096", cores: 2.5, sshPort: "2222", autostart: "yes",
    shares: "~/src:/mnt/src", reasoning: null, sshKey: "ssh-ed25519 AAAA", command: "rm -rf /" }, Model.emptyForm("permanent"))
  eq(wrong.rejected.sort(), ["autostart", "cores", "kind", "memory", "name", "reasoning", "shares", "sshPort", "template"])
  eq(wrong.form, Model.emptyForm("permanent"))
  eq(Model.applyAgentReply({ sshPort: null, shares: [] }, Model.emptyForm("permanent")).form.sshPort, "")
  eq(Model.applyAgentReply({ sshPort: null, shares: [] }, Model.emptyForm("permanent")).form.advanced, false)
  eq(Model.applyAgentReply({ sshPort: 2222 }, Model.emptyForm("permanent")).form.advanced, true)
  eq(Model.applyAgentReply({ shares: [{ source: "/a", mountPoint: "/b" }] }, Model.emptyForm("permanent")).form.advanced, true)
  eq(Model.applyAgentReply({ shares: [{ source: "/a" }] }, Model.emptyForm("permanent")).rejected, ["shares"])
  eq(Model.applyAgentReply(null, Model.emptyForm()).form, Model.emptyForm())
})

test("fill → validate → snippet equals a typed form; hostile values only reach the validator", () => {
  const filled = Model.applyAgentReply(reply, Model.emptyForm("disposable")).form
  const typed = Object.assign(Model.emptyForm("permanent"), { name: "py-box", template: "python", memory: "4096", cores: "2", sshPort: "2222", shares: "~/src:/mnt/src", advanced: true })
  eq(filled, typed)
  eq(Model.validateForm(filled, rows, TEMPLATES, HOME, STATE_DIR).errors, {})
  eq(Model.machineSnippet(filled, rows, TEMPLATES, HOME, STATE_DIR), Model.machineSnippet(typed, rows, TEMPLATES, HOME, STATE_DIR))
  const hostile = Model.applyAgentReply({ kind: "permanent", name: "x; rm -rf /", template: "$(id)", shares: [{ source: "/etc", mountPoint: "/nix/store" }], reasoning: "x" }, Model.emptyForm()).form
  const check = Model.validateForm(hostile, rows, TEMPLATES, HOME, STATE_DIR)
  ok(check.errors.name && check.errors.template && check.errors.shares)
  eq(Model.machineSnippet(hostile, rows, TEMPLATES, HOME, STATE_DIR), null)
  eq(Model.submitArgvs(hostile, rows, TEMPLATES, HOME, STATE_DIR, { upstreamOk: true, pkgScript: "/x" }), null)
})

// The envelope claude -p --output-format json printed on the laptop, 2026-09-21,
// with an expired login (exit 1). Trimmed to the fields that matter.
const EXPIRED = JSON.stringify({ type: "result", subtype: "success", is_error: true, api_error_status: null,
  terminal_reason: "api_error", num_turns: 1, result: "Failed to authenticate: OAuth session expired and could not be refreshed" })
const STDIN_WARNING = "Warning: no stdin data received in 3s, proceeding without it. If piping from a slow command, redirect stdin explicitly: < /dev/null to skip, or wait longer.\n"

test("agentFailure: claude's own message, then stderr, then the exit code (#8)", () => {
  eq(Model.agentFailure(EXPIRED, STDIN_WARNING, 1), "Failed to authenticate: OAuth session expired and could not be refreshed")
  eq(Model.agentFailure("", STDIN_WARNING, 1), "the agent failed (exit 1)")
  eq(Model.agentFailure("", "error: something broke\n", 2), "something broke")
  eq(Model.agentFailure(envelope(reply), "", 0), "")
  eq(Model.agentFailure(EXPIRED, "", 0), "Failed to authenticate: OAuth session expired and could not be refreshed")
  eq(Model.agentFailure("not json at all", "", 0), "the agent gave no usable answer")
  const long = Model.agentFailure(JSON.stringify({ is_error: true, result: "x".repeat(300) }), "", 1)
  eq(long.length, 160)
  eq(Model.agentFailure(JSON.stringify({ is_error: true, result: "bad\u001b[31m\nline" }), "", 1), "bad[31mline")
})

test("parseAgentReply scans a hostile reply in linear time (#35)", () => {
  // The measured regression: this shape took 1.5 s at 1 KB, 6 s at 2 KB and
  // 25 s at 4 KB through the old nested loop, on the UI thread.
  for (const n of [500, 1000, 2000]) {
    const hostile = "x" + "{".repeat(n) + "}".repeat(n)
    const started = Date.now()
    eq(Model.parseAgentReply(hostile), null)
    ok(Date.now() - started < 500, (n * 2) + " bytes took " + (Date.now() - started) + " ms")
  }
})

test("parseAgentReply still finds a proposal wrapped in prose (#35)", () => {
  // The behaviour the old loop had, which the new scan must keep.
  eq(Model.parseAgentReply('Sure:\n{"kind":"disposable","name":"t1"}\nAnything else?'),
    { kind: "disposable", name: "t1" })
  // Outermost-first: the envelope wins over a nested object, as before.
  const nested = '{"name":"outer","inner":{"kind":"disposable","name":"inner"}}'
  eq(Model.parseAgentReply(nested).name, "outer")
})

test("parseAgentReply is not fooled by a brace inside a string (#35)", () => {
  // A depth counter that ignores strings truncates this to {"name":"a} .
  eq(Model.parseAgentReply('{"name":"a}b","kind":"disposable"}'),
    { name: "a}b", kind: "disposable" })
  eq(Model.parseAgentReply('{"name":"q\\"}","kind":"disposable"}').kind, "disposable")
})

test("parseAgentReply ignores unbalanced braces around a reply (#35)", () => {
  eq(Model.parseAgentReply('{{{ {"kind":"disposable"} }}}'), { kind: "disposable" })
  eq(Model.parseAgentReply("{{{{"), null)
  eq(Model.parseAgentReply("}}}}"), null)
  eq(Model.parseAgentReply(""), null)
})
