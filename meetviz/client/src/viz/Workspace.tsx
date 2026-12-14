import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import Papa from "papaparse";
import { Config, Dataset, Row, defaultConfig, filterRows, parseFile } from "./parse";
import { useWorkspace } from "./useWorkspace";
import Icon from "../Icon";
import { useT } from "../i18n";

function buildOption(ds: Dataset, c: Config, rows: Row[]): any | null {
  const xi = ds.columns.findIndex((k) => k.name === c.x), yi = ds.columns.findIndex((k) => k.name === c.y);
  const base: any = { title: { text: c.title, left: "center" }, tooltip: { trigger: "item" }, grid: { containLabel: true } };
  if (c.chart === "histogram") {
    if (xi < 0) return null;
    const v = rows.map((r) => r[xi]).filter((n): n is number => typeof n === "number");
    if (!v.length) return null;
    const mn = Math.min(...v), mx = Math.max(...v), w = (mx - mn) / c.bins || 1, cnt: number[] = Array(c.bins).fill(0);
    v.forEach((n) => cnt[Math.min(c.bins - 1, Math.floor((n - mn) / w))]++);
    return { ...base, tooltip: { trigger: "axis" }, xAxis: { type: "category", name: c.xLabel || c.x, data: cnt.map((_, i) => (mn + i * w).toFixed(1)) }, yAxis: { type: "value", name: c.yLabel || "Count" }, series: [{ type: "bar", data: cnt, barCategoryGap: "4%" }] };
  }
  if (c.chart === "scatter") {
    if (xi < 0 || yi < 0) return null;
    const pts = rows.filter((r) => typeof r[xi] === "number" && typeof r[yi] === "number").map((r) => [r[xi], r[yi]]);
    return { ...base, xAxis: { type: "value", scale: true, name: c.xLabel || c.x }, yAxis: { type: "value", scale: true, name: c.yLabel || c.y }, series: [{ type: "scatter", data: pts }] };
  }
  if (xi < 0) return null;
  const g = new Map<string, number[]>();
  for (const r of rows) { const k = String(r[xi] ?? "(empty)"), a = g.get(k) || []; a.push(yi >= 0 && typeof r[yi] === "number" ? (r[yi] as number) : NaN); g.set(k, a); }
  const useCount = c.agg === "count" || yi < 0;
  let data = [...g].map(([k, a]) => {
    const n = a.filter((x) => !isNaN(x)), sum = n.reduce((s, x) => s + x, 0);
    return [k, +(useCount ? a.length : c.agg === "sum" ? sum : n.length ? sum / n.length : 0).toFixed(4)] as [string, number];
  });
  if (ds.columns[xi].type === "date") data.sort((a, b) => a[0].localeCompare(b[0])); else if (c.chart !== "line") data.sort((a, b) => b[1] - a[1]);
  data = data.slice(0, 100);
  if (c.chart === "pie") return { ...base, legend: { bottom: 0, type: "scroll" }, series: [{ type: "pie", radius: "60%", data: data.map(([name, value]) => ({ name, value })) }] };
  return { ...base, tooltip: { trigger: "axis" }, xAxis: { type: "category", name: c.xLabel || c.x, data: data.map((d) => d[0]) }, yAxis: { type: "value", name: c.yLabel || (useCount ? "Count" : c.y) }, series: [{ type: c.chart, data: data.map((d) => d[1]) }] };
}

const download = (name: string, blob: Blob) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export default function Workspace({ token, isHost }: { token: string; isHost: boolean }) {
  const { t } = useT();
  const { state, status, err, setErr, setLocal, send } = useWorkspace(token);
  const [busy, setBusy] = useState(false);
  const ds = state?.dataset || null, cfg = state?.config;
  const canEdit = isHost || state?.mode === "everyone";
  const rows = useMemo(() => (ds && cfg ? filterRows(ds, cfg) : []), [ds, cfg]);
  const div = useRef<HTMLDivElement>(null), chart = useRef<echarts.ECharts | null>(null);
  const cfgRef = useRef<Config | undefined>(cfg), timer = useRef<ReturnType<typeof setTimeout>>();
  cfgRef.current = cfg;

  useEffect(() => {
    if (!div.current) return;
    const c = echarts.init(div.current); chart.current = c;
    const r = () => c.resize(); window.addEventListener("resize", r);
    return () => { window.removeEventListener("resize", r); c.dispose(); chart.current = null; };
  }, [!!ds]);
  useEffect(() => {
    if (!chart.current || !ds || !cfg) return;
    chart.current.setOption(buildOption(ds, cfg, rows) || { title: { text: t("Select the columns for this chart type"), left: "center", top: "middle" } }, true);
  }, [ds, cfg, rows, !!ds]);

  const update = (p: Partial<Config>) => {
    if (!cfgRef.current || !canEdit) return;
    const next = { ...cfgRef.current, ...p }; cfgRef.current = next;
    setLocal((s) => s && { ...s, config: next });
    clearTimeout(timer.current); timer.current = setTimeout(() => send({ type: "set_config", config: next }), 300);
  };
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    setBusy(true); setErr("");
    try {
      const d = await parseFile(f);
      const num = d.columns.find((c) => c.type === "number"), cat = d.columns.find((c) => c.type !== "number") || d.columns[0];
      const config: Config = { ...defaultConfig(), x: cat.name, y: num?.name || "", agg: num ? "sum" : "count", title: d.name };
      setLocal((s) => s && { ...s, dataset: d, config });
      send({ type: "set_dataset", dataset: d, config });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  const png = () => chart.current && download("chart.png", new Blob([Uint8Array.from(atob(chart.current.getDataURL({ pixelRatio: 2, backgroundColor: "#fff" }).split(",")[1]), (c) => c.charCodeAt(0))], { type: "image/png" }));
  const csv = () => ds && download("filtered-data.csv", new Blob([Papa.unparse({ fields: ds.columns.map((c) => c.name), data: rows })], { type: "text/csv" }));
  const report = () => {
    if (!ds || !chart.current || !cfg) return;
    const stats = ds.columns.map((c, i) => {
      if (c.type !== "number") return `<tr><td>${esc(c.name)}</td><td>${c.type}</td><td colspan=3>-</td></tr>`;
      const v = rows.map((r) => r[i]).filter((n): n is number => typeof n === "number");
      return `<tr><td>${esc(c.name)}</td><td>number</td><td>${v.length ? Math.min(...v) : "-"}</td><td>${v.length ? Math.max(...v) : "-"}</td><td>${v.length ? (v.reduce((s, n) => s + n, 0) / v.length).toFixed(3) : "-"}</td></tr>`;
    }).join("");
    const html = `<!doctype html><meta charset=utf-8><title>${esc(cfg.title || ds.name)}</title><body style="font-family:sans-serif;max-width:900px;margin:2em auto"><h1>${esc(cfg.title || ds.name)}</h1><p>Dataset: ${esc(ds.name)} · ${rows.length} of ${ds.rows.length} rows shown · generated ${new Date().toLocaleString()}</p><img style="max-width:100%" src="${chart.current.getDataURL({ pixelRatio: 2, backgroundColor: "#fff" })}"><h2>Column summary</h2><table border=1 cellpadding=6 style="border-collapse:collapse"><tr><th>Column</th><th>Type</th><th>Min</th><th>Max</th><th>Mean</th></tr>${stats}</table>`;
    download("report.html", new Blob([html], { type: "text/html" }));
  };

  const numCols = ds?.columns.filter((c) => c.type === "number") || [];
  const dis = !canEdit;
  const sel = (v: string, on: (s: string) => void, cols: { name: string }[], blank?: string) => (
    <select value={v} disabled={dis} onChange={(e) => on(e.target.value)}>{blank !== undefined && <option value="">{blank}</option>}{cols.map((c) => <option key={c.name}>{c.name}</option>)}</select>);
  const fType = ds?.columns.find((c) => c.name === cfg?.fCol)?.type;

  const toggleMode = () => { if (!state) return; const mode = state.mode === "everyone" ? "host" : "everyone"; setLocal((s) => s && { ...s, mode }); send({ type: "set_mode", mode }); };
  return (
    <section className="workspace">
      <div className="wsbar">
        <h3 className="ws-title"><Icon name="chart" size={18} />{t("Data workspace")}</h3>
        <span className={"pill " + (status === "live" ? "connected" : "reconnecting")}><i />{status === "live" ? t("Live sync") : t("Reconnecting…")}</span>
        <span className="muted small">{canEdit ? (isHost ? t("You control this workspace") : t("Host allowed everyone to edit")) : t("View only: the host controls this workspace")}</span>
        <span className="spacer" />
        {isHost && state && <div className="switch-row compact"><span>{t("Let participants edit")}</span><button type="button" role="switch" aria-checked={state.mode === "everyone"} className={"switch" + (state.mode === "everyone" ? " on" : "")} onClick={toggleMode}><i /></button></div>}
        {canEdit && <label className="btn primary"><Icon name="upload" size={16} />{busy ? t("Reading…") : t("Upload CSV / XLSX / JSON")}<input type="file" hidden accept=".csv,.xlsx,.json" onChange={onFile} disabled={busy} /></label>}
       {canEdit && ds && (
  <button
    type="button"
    className="btn"
    onClick={() => {
      send({ type: "clear_dataset" });
      setLocal((s) => s && { ...s, dataset: null, config: defaultConfig() });
    }}
  >
    {t("Clear dataset")}
  </button>
)}
      </div>
      {err && <div className="banner" role="alert" onClick={() => setErr("")}>{t(err)}</div>}
      {!state && <p className="muted">{t("Connecting to the workspace…")}</p>}
      {state && !ds && <p className="empty">{canEdit ? t("Upload a dataset to start. Everyone in the meeting will see it instantly.") : t("Waiting for the host to share a dataset.")}</p>}
      {ds && cfg && (<>
        <div className="controls">
          <label>{t("Chart")} <select value={cfg.chart} disabled={dis} onChange={(e) => update({ chart: e.target.value as Config["chart"] })}>{["bar", "line", "pie", "scatter", "histogram"].map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></label>
          <label>{cfg.chart === "scatter" || cfg.chart === "histogram" ? t("X / value") : t("Category")} {sel(cfg.x, (x) => update({ x }), cfg.chart === "scatter" || cfg.chart === "histogram" ? numCols : ds.columns)}</label>
          {cfg.chart !== "histogram" && <label>{t("Y")} {sel(cfg.y, (y) => update({ y }), numCols, t("(none)"))}</label>}
          {["bar", "line", "pie"].includes(cfg.chart) && <label>{t("Aggregate")} <select value={cfg.agg} disabled={dis} onChange={(e) => update({ agg: e.target.value as Config["agg"] })}>{["sum", "avg", "count"].map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></label>}
          {cfg.chart === "histogram" && <label>{t("Bins")} <input type="number" min={2} max={100} value={cfg.bins} disabled={dis} onChange={(e) => update({ bins: Math.max(2, Math.min(100, Math.round(+e.target.value) || 10)) })} /></label>}
          <label>{t("Title")} <input value={cfg.title} maxLength={100} disabled={dis} onChange={(e) => update({ title: e.target.value })} /></label>
          <label>{t("X label")} <input value={cfg.xLabel} maxLength={100} disabled={dis} onChange={(e) => update({ xLabel: e.target.value })} /></label>
          <label>{t("Y label")} <input value={cfg.yLabel} maxLength={100} disabled={dis} onChange={(e) => update({ yLabel: e.target.value })} /></label>
          <label>{t("Search")} <input value={cfg.search} maxLength={100} disabled={dis} onChange={(e) => update({ search: e.target.value })} placeholder={t("any column")} /></label>
          <label>{t("Filter column")} {sel(cfg.fCol, (fCol) => update({ fCol, fMin: "", fMax: "", fText: "" }), ds.columns, t("(none)"))}</label>
          {fType === "number" ? <><label>{t("Min")} <input type="number" value={cfg.fMin} disabled={dis} onChange={(e) => update({ fMin: e.target.value })} /></label><label>{t("Max")} <input type="number" value={cfg.fMax} disabled={dis} onChange={(e) => update({ fMax: e.target.value })} /></label></>
            : cfg.fCol && <label>{t("Contains")} <input value={cfg.fText} maxLength={100} disabled={dis} onChange={(e) => update({ fText: e.target.value })} /></label>}
        </div>
        <div ref={div} className="chart" />
        <div className="wsbar"><button onClick={png}><Icon name="download" size={15} />{t("Export PNG")}</button><button onClick={csv}><Icon name="download" size={15} />{t("Export filtered CSV")}</button><button onClick={report}><Icon name="download" size={15} />{t("Export report (HTML)")}</button>
          <span className="muted small">{t("{a} / {b} rows · {c} columns", { a: rows.length, b: ds.rows.length, c: ds.columns.length })}</span></div>
        <div className="tablebox"><table><thead><tr>{ds.columns.map((c) => <th key={c.name}>{c.name}<small> {c.type}</small></th>)}</tr></thead>
          <tbody>{rows.slice(0, 50).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v === null ? "" : String(v)}</td>)}</tr>)}</tbody></table>
          {rows.length > 50 && <p className="muted small" style={{ padding: "0 12px" }}>{t("Showing the first 50 rows.")}</p>}</div>
      </>)}
    </section>
  );
}
