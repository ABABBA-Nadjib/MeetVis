import test from "node:test";
import assert from "node:assert/strict";
import { applyMessage, emptyWorkspace, validateConfig, validateDataset, defaultConfig, LIMITS } from "../src/workspace.js";
import { createStore } from "../src/store.js";

const ds = { name: "t.csv", columns: [{ name: "a", type: "string" }, { name: "b", type: "number" }], rows: [["x", 1], ["y", 2]] };

test("valid dataset is accepted", () => assert.deepEqual(validateDataset(ds).rows.length, 2));
test("ragged row rejected", () => assert.throws(() => validateDataset({ ...ds, rows: [["x"]] }), /Malformed row/));
test("object cell rejected", () => assert.throws(() => validateDataset({ ...ds, rows: [["x", {}]] }), /Invalid cell/));
test("NaN/Infinity cell rejected", () => assert.throws(() => validateDataset({ ...ds, rows: [["x", Infinity]] })));
test("too many rows rejected", () => assert.throws(() => validateDataset({ ...ds, rows: Array(LIMITS.rows + 1).fill(["x", 1]) }), /at most/));
test("duplicate column rejected", () => assert.throws(() => validateDataset({ ...ds, columns: [ds.columns[0], ds.columns[0]], rows: [] }), /Duplicate/));
test("bad column type rejected", () => assert.throws(() => validateDataset({ ...ds, columns: [{ name: "a", type: "evil" }, ds.columns[1]] })));
test("config: unknown chart rejected", () => assert.throws(() => validateConfig({ ...defaultConfig(), chart: "3d" }), /chart/));
test("config: bins out of range rejected", () => assert.throws(() => validateConfig({ ...defaultConfig(), bins: 500 })));
test("config: extra keys are dropped", () => assert.equal("evil" in validateConfig({ ...defaultConfig(), evil: 1 }), false));
test("participant cannot edit when mode=host", () => assert.throws(() => applyMessage(emptyWorkspace(), { type: "set_config", config: defaultConfig() }, false), /host/));
test("host can edit; version increments", () => assert.equal(applyMessage(emptyWorkspace(), { type: "set_dataset", dataset: ds }, true).ws.version, 1));
test("participant can edit when mode=everyone", () => {
  const ws = applyMessage(emptyWorkspace(), { type: "set_mode", mode: "everyone" }, true).ws;
  assert.equal(applyMessage(ws, { type: "set_config", config: { ...defaultConfig(), chart: "pie" } }, false).out.config.chart, "pie");
});
test("participant cannot change mode", () => assert.throws(() => applyMessage(emptyWorkspace(), { type: "set_mode", mode: "everyone" }, false)));
test("unknown message type rejected", () => assert.throws(() => applyMessage(emptyWorkspace(), { type: "x" }, true)));
test("memory store round-trip", async () => {
  const s = await createStore("");
  await s.createMeeting("abc", Buffer.from("h"));
  assert.ok(await s.getMeeting("abc")); assert.equal(await s.getMeeting("nope"), null);
  const w = applyMessage(emptyWorkspace(), { type: "set_dataset", dataset: ds }, true).ws;
  await s.saveWorkspace("abc", w);
  assert.equal((await s.loadWorkspace("abc")).dataset.rows.length, 2);
});
