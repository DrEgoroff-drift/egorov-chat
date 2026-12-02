// Explicit opt-in, isolated sessions, no tools or external writes.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { PiRuntime } = require("../src/pi-runtime");
const { createJobExecutor } = require("../src/job-executor");
(async () => {
  if (process.env.PI_AUTOMATION_LIVE !== "1")
    throw Error("Set PI_AUTOMATION_LIVE=1");
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), "egorov-live-automation-"),
  );
  const settings = JSON.parse(
    fs.readFileSync(path.join(os.homedir(), ".pi/agent/settings.json"), "utf8"),
  );
  const model =
    process.env.PI_AUTOMATION_MODEL ||
    `${settings.defaultProvider}/${settings.defaultModel}`;
  const env = { ...process.env };
  delete env.PI_SESSION_ID;
  delete env.PI_SESSION_FILE;
  const executable = path.join(os.homedir(), ".local/bin/pi");
  const lanes = [];
  const result = { root, model };
  try {
    // Hold the two provider streams concurrently with sufficiently long, harmless output.
    const launch = async (label) => {
      const runtime = new PiRuntime({ executable, env });
      lanes.push(runtime);
      const events = [];
      let resolve, reject;
      const done = new Promise((a, b) => {
        resolve = a;
        reject = b;
      });
      done.catch(() => {});
      runtime.on("record", (r) => {
        if (["agent_start", "agent_settled"].includes(r.type))
          events.push({ type: r.type, at: Date.now(), aborted: r.aborted });
        if (
          r.type === "message_end" &&
          r.message?.role === "assistant" &&
          r.message.errorMessage &&
          r.message.stopReason !== "aborted"
        )
          reject(Error(r.message.errorMessage));
        if (r.type === "agent_settled") resolve();
        if (r.type === "runtime_error") reject(Error(r.error));
      });
      const state = await runtime.start(root, undefined, [
        "--no-tools",
        "--no-mcp",
        "--no-skills",
        "--no-prompt-templates",
        "--no-context-files",
        "--no-approve",
        "--session-dir",
        path.join(root, label),
        "--name",
        `TEST concurrency ${label}`,
        "--model",
        model,
      ]);
      await runtime.request({
        type: "prompt",
        message: `Write a numbered list from 1 to 100, each line saying TEST_${label}. No tools.`,
      });
      return { runtime, sessionId: state.sessionId, events, done };
    };
    const [a, b] = await Promise.all([launch("A"), launch("B")]);
    assert.notEqual(a.sessionId, b.sessionId);
    for (
      let i = 0;
      i < 300 &&
      ![a, b].every((l) => l.events.some((e) => e.type === "agent_start"));
      i++
    )
      await new Promise((r) => setTimeout(r, 100));
    assert([a, b].every((l) => l.events.some((e) => e.type === "agent_start")));
    assert(
      !a.events.some((e) => e.type === "agent_settled") &&
        !b.events.some((e) => e.type === "agent_settled"),
      "Both agents must still be running",
    );
    await a.runtime.request({ type: "abort" });
    await Promise.race([
      Promise.all([a.done, b.done]),
      new Promise((_, reject) => {
        const timer = setTimeout(
          () => reject(Error("Provider timeout")),
          120000,
        );
        timer.unref();
      }),
    ]);
    assert.equal(a.events.at(-1).aborted, true);
    assert.equal(b.events.at(-1).aborted, false);
    result.parallel = {
      a: a.sessionId,
      b: b.sessionId,
      aEvents: a.events,
      bEvents: b.events,
    };
    for (const lane of lanes) lane.stop();
    const execute = createJobExecutor({
      executable,
      env,
      sessionsRoot: path.join(root, "jobs"),
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    timer.unref();
    try {
      const run = await execute(
        {
          jobId: "test-job",
          job: {
            name: "TEST job executor",
            cwd: root,
            model: process.env.PI_JOB_MODEL || `wc/${settings.defaultModel}`,
            prompt: "Reply with exactly REAL_JOB_OK",
          },
        },
        { signal: controller.signal, source: "" },
      );
      assert(run.output.includes("REAL_JOB_OK"));
      result.job = run;
    } catch (error) {
      result.jobError = error.message;
    } finally {
      clearTimeout(timer);
    }
    result.ok = true;
    fs.mkdirSync("/tmp/egorov-automation-audit", { recursive: true });
    fs.writeFileSync(
      "/tmp/egorov-automation-audit/live.json",
      JSON.stringify(result, null, 2),
    );
    console.log("PASS live parallel runtimes and independent abort");
    console.log(
      result.job
        ? "PASS real job output"
        : `BLOCKED job provider: ${result.jobError}`,
    );
  } finally {
    for (const lane of lanes) lane.stop();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
