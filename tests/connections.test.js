const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { Connections } = require("../src/connections");
test("MCP switch is real, preserves secrets and unrelated keys, rejects stale revisions", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "connections-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "mcp.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      extra: true,
      mcpServers: {
        test: {
          url: "https://example.invalid",
          headers: { Authorization: "test-fixture-secret" },
        },
      },
    }),
  );
  const api = new Connections(file),
    before = api.snapshot();
  assert.equal(JSON.stringify(before).includes("test-fixture-secret"), false);
  const after = api.toggle({
    name: "test",
    enabled: false,
    expectedRevision: before.revision,
  });
  assert.equal(after.servers[0].enabled, false);
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(saved.extra, true);
  assert.equal(
    saved.mcpServers.test.headers.Authorization,
    "test-fixture-secret",
  );
  assert.throws(
    () =>
      api.toggle({
        name: "test",
        enabled: true,
        expectedRevision: before.revision,
      }),
    /изменена/,
  );
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const backup = fs.readdirSync(root).find((f) => f.includes(".backup-"));
  assert.equal(fs.statSync(path.join(root, backup)).mode & 0o777, 0o600);
});
