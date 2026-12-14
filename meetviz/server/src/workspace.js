// Pure validation + permission logic for the shared data workspace (no dependencies, unit-tested).
export const LIMITS = { rows: 50000, cols: 100, str: 500, name: 100 };
export class ValidationError extends Error {}
const bad = (m) => { throw new ValidationError(m); };
const CHARTS = ["bar", "line", "pie", "scatter", "histogram"], AGGS = ["sum", "avg", "count"], TYPES = ["number", "date", "string"];

export const defaultConfig = () => ({ chart: "bar", x: "", y: "", agg: "sum", bins: 10, title: "", xLabel: "", yLabel: "", search: "", fCol: "", fMin: "", fMax: "", fText: "" });
export const emptyWorkspace = () => ({ dataset: null, config: defaultConfig(), mode: "host", version: 0 });

export function validateConfig(c) {
  if (!c || typeof c !== "object") bad("Invalid configuration.");
  const d = defaultConfig(), out = {};
  for (const k of Object.keys(d)) {
    const v = c[k] ?? d[k];
    if (k === "chart") { if (!CHARTS.includes(v)) bad("Invalid chart type."); }
    else if (k === "agg") { if (!AGGS.includes(v)) bad("Invalid aggregation."); }
    else if (k === "bins") { if (!Number.isInteger(v) || v < 2 || v > 100) bad("Bins must be an integer from 2 to 100."); }
    else if (typeof v !== "string" || v.length > LIMITS.name) bad("Invalid value for " + k + ".");
    out[k] = v;
  }
  return out;
}

export function validateDataset(d) {
  if (!d || typeof d !== "object") bad("Invalid dataset.");
  if (typeof d.name !== "string" || !d.name || d.name.length > LIMITS.name) bad("Invalid dataset name.");
  if (!Array.isArray(d.columns) || !d.columns.length || d.columns.length > LIMITS.cols) bad("Dataset must have 1-" + LIMITS.cols + " columns.");
  const names = new Set();
  for (const c of d.columns) {
    if (!c || typeof c.name !== "string" || !c.name || c.name.length > LIMITS.name || !TYPES.includes(c.type)) bad("Invalid column definition.");
    if (names.has(c.name)) bad("Duplicate column name: " + c.name);
    names.add(c.name);
  }
  if (!Array.isArray(d.rows) || d.rows.length > LIMITS.rows) bad("Dataset must have at most " + LIMITS.rows + " rows.");
  for (const r of d.rows) {
    if (!Array.isArray(r) || r.length !== d.columns.length) bad("Malformed row.");
    for (const v of r) {
      const t = typeof v;
      if (v === null || t === "boolean") continue;
      if (t === "number" && Number.isFinite(v)) continue;
      if (t === "string" && v.length <= LIMITS.str) continue;
      bad("Invalid cell value.");
    }
  }
  return { name: d.name, columns: d.columns.map((c) => ({ name: c.name, type: c.type })), rows: d.rows };
}

/** Returns { ws: nextWorkspace, out: message to broadcast to the other participants }. */
export function applyMessage(ws, msg, isHost) {
  if (!msg || typeof msg !== "object") bad("Invalid message.");
  const canEdit = isHost || ws.mode === "everyone";
  const deny = () => bad("Only the host can change the dashboard.");
  const v = ws.version + 1;
  switch (msg.type) {
    case "set_mode":
      if (!isHost) bad("Only the host can change who may edit.");
      if (!["host", "everyone"].includes(msg.mode)) bad("Invalid mode.");
      return { ws: { ...ws, mode: msg.mode, version: v }, out: { type: "mode", mode: msg.mode } };
    case "set_config": {
      if (!canEdit) deny();
      const config = validateConfig(msg.config);
      return { ws: { ...ws, config, version: v }, out: { type: "config", config } };
    }
    case "set_dataset": {
      if (!canEdit) deny();
      const dataset = validateDataset(msg.dataset);
      const config = msg.config ? validateConfig(msg.config) : defaultConfig();
      return { ws: { ...ws, dataset, config, version: v }, out: { type: "dataset", dataset, config } };
    }
    case "clear_dataset": {
      if (!canEdit) deny();
      const config = defaultConfig();
      return { ws: { ...ws, dataset: null, config, version: v }, out: { type: "dataset", dataset: null, config } };
    }
    default: bad("Unknown message type.");
  }
}
