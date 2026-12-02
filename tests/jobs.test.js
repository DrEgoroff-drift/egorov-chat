const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { Jobs } = require("../src/jobs");
function setup(t, execute = async () => ({ output: "done" })) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jobs-"));
  let now = 1000000,
    capacity = false;
  const opts = {
    file: path.join(root, "jobs.json"),
    execute,
    now: () => now,
    capacity: () => capacity,
  };
  const jobs = new Jobs(opts);
  t.after(() => {
    jobs.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return {
    jobs,
    opts,
    root,
    allow: () => {
      capacity = true;
    },
    advance: (ms) => {
      now += ms;
    },
    create: (extra) =>
      jobs.create({
        name: "Test",
        prompt: "Summarize",
        cwd: root,
        model: "fixture/model",
        ...extra,
      }),
  };
}
test("jobs persist, manual clicks deduplicate, completion and output are durable", async (t) => {
  const h = setup(t),
    job = h.create();
  h.jobs.run(job.id);
  h.jobs.run(job.id);
  assert.equal(h.jobs.snapshot().runs.length, 1);
  h.allow();
  await h.jobs.tick();
  assert.equal(h.jobs.snapshot().runs[0].status, "succeeded");
  const restored = new Jobs(h.opts);
  assert.equal(restored.snapshot().runs[0].output, "done");
  assert.equal(restored.snapshot().jobs.length, 1);
});
test("missed intervals coalesce; pause blocks schedule but manual run is allowed", async (t) => {
  const h = setup(t),
    job = h.create({ mode: "interval", intervalMinutes: 1 });
  h.advance(60000 * 100);
  await h.jobs.tick();
  await h.jobs.tick();
  assert.equal(h.jobs.snapshot().runs.length, 1);
  assert.equal(h.jobs.snapshot().jobs[0].nextRunAt, h.opts.now() + 60000);
  h.jobs.pause(job.id, true);
  h.advance(60000 * 20);
  await h.jobs.tick();
  assert.equal(h.jobs.snapshot().runs.length, 1);
  h.jobs.cancel(h.jobs.snapshot().runs[0].id);
  h.jobs.run(job.id);
  assert.equal(h.jobs.snapshot().runs.length, 2);
});
test("once schedule fires once across restart and interrupted work is never automatically repeated", async (t) => {
  const h = setup(t);
  h.create({ mode: "once", at: new Date(h.opts.now() + 1000).toISOString() });
  h.advance(2000);
  await h.jobs.tick();
  const restored = new Jobs(h.opts);
  await restored.tick();
  assert.equal(restored.snapshot().runs.length, 1);
  restored.data.runs[0].status = "running";
  restored.save();
  const afterCrash = new Jobs(h.opts);
  assert.equal(afterCrash.snapshot().runs[0].status, "interrupted");
});
test("unchanged source skips model; changed file runs again, symlink escapes rejected", async (t) => {
  let calls = 0;
  const h = setup(t, async () => {
    calls++;
    return { output: "analyzed" };
  });
  fs.writeFileSync(path.join(h.root, "input.txt"), "one");
  const job = h.create({ source: "input.txt", onlyChanges: true });
  h.jobs.run(job.id);
  h.allow();
  await h.jobs.tick();
  h.jobs.run(job.id);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(calls, 1);
  fs.writeFileSync(path.join(h.root, "input.txt"), "two");
  h.jobs.run(job.id);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(calls, 2);
  assert.throws(() => h.create({ source: "../secret.txt" }));
  fs.symlinkSync("/etc/hosts", path.join(h.root, "escape.txt"));
  assert.throws(() => h.create({ source: "escape.txt" }), /вне папки/);
});
test("queued cancel does not invoke executor; failures keep journal and do not retry", async (t) => {
  let calls = 0;
  const h = setup(t, async () => {
      calls++;
      throw Error("failure");
    }),
    job = h.create();
  const run = h.jobs.run(job.id);
  h.jobs.cancel(run.id);
  h.allow();
  await h.jobs.tick();
  assert.equal(calls, 0);
  h.jobs.run(job.id);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(calls, 1);
  assert.equal(h.jobs.snapshot().runs[1].status, "failed");
});
