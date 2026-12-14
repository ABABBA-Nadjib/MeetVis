import Papa from "papaparse";
import * as XLSX from "xlsx";

export type Cell = string | number | boolean | null;
export type Row = Cell[];
export interface Col { name: string; type: "number" | "date" | "string" }
export interface Dataset { name: string; columns: Col[]; rows: Row[] }
export interface Config {
  chart: "bar" | "line" | "pie" | "scatter" | "histogram"; x: string; y: string; agg: "sum" | "avg" | "count"; bins: number;
  title: string; xLabel: string; yLabel: string; search: string; fCol: string; fMin: string; fMax: string; fText: string;
}
export const defaultConfig = (): Config => ({ chart: "bar", x: "", y: "", agg: "sum", bins: 10, title: "", xLabel: "", yLabel: "", search: "", fCol: "", fMin: "", fMax: "", fText: "" });

const MAX_BYTES = 5 * 1024 * 1024, MAX_ROWS = 50000, MAX_COLS = 100;

export async function parseFile(f: File): Promise<Dataset> {
  const ext = f.name.split(".").pop()?.toLowerCase() || "";
  if (!["csv", "xlsx", "json"].includes(ext)) throw new Error("Unsupported file type. Upload a CSV, XLSX or JSON file.");
  if (f.size > MAX_BYTES) throw new Error("File is too large (max 5 MB).");
  let objs: Record<string, unknown>[];
  try {
    if (ext === "csv") objs = Papa.parse<Record<string, unknown>>(await f.text(), { header: true, skipEmptyLines: true, dynamicTyping: true }).data;
    else if (ext === "json") {
      let j = JSON.parse(await f.text());
      if (!Array.isArray(j) && j && typeof j === "object") j = Object.values(j).find(Array.isArray);
      if (!Array.isArray(j) || !j.length || typeof j[0] !== "object" || j[0] === null) throw new Error();
      objs = j;
    } else {
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      objs = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null });
    }
  } catch { throw new Error("Could not read the file. Check that it is a valid " + ext.toUpperCase() + " with a header row / array of records."); }
  if (!objs.length) throw new Error("The file contains no data rows.");
  if (objs.length > MAX_ROWS) throw new Error("Too many rows (max " + MAX_ROWS + ").");
  const names = [...new Set(objs.slice(0, 200).flatMap((o) => Object.keys(o)))].filter((n) => n && n.length <= 100).slice(0, MAX_COLS);
  if (!names.length) throw new Error("No columns found.");
  const norm = (v: unknown): Cell => {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v === "boolean") return v;
    const s = typeof v === "string" ? v.trim() : JSON.stringify(v);
    return s === "" ? null : s.slice(0, 500);
  };
  const rows: Row[] = objs.map((o) => names.map((n) => norm(o[n])));
  const columns: Col[] = names.map((name, c) => {
    const vals = rows.map((r) => r[c]).filter((v) => v !== null);
    let type: Col["type"] = "string";
    if (vals.length && vals.every((v) => typeof v === "number")) type = "number";
    else if (vals.length && vals.every((v) => typeof v === "string" && /^\d+(\.\d+)?$/.test(v))) { type = "number"; rows.forEach((r) => { if (r[c] !== null) r[c] = Number(r[c]); }); }
    else if (vals.length && vals.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) && !isNaN(Date.parse(v)))) type = "date";
    return { name, type };
  });
  return { name: f.name.slice(0, 100), columns, rows };
}

export function filterRows(ds: Dataset, c: Config): Row[] {
  const q = c.search.trim().toLowerCase();
  const fi = ds.columns.findIndex((k) => k.name === c.fCol);
  const num = fi >= 0 && ds.columns[fi].type === "number";
  const min = c.fMin === "" ? -Infinity : Number(c.fMin), max = c.fMax === "" ? Infinity : Number(c.fMax), t = c.fText.trim().toLowerCase();
  return ds.rows.filter((r) => {
    if (q && !r.some((v) => v !== null && String(v).toLowerCase().includes(q))) return false;
    if (fi >= 0) {
      const v = r[fi];
      if (num) { if (typeof v !== "number" || v < min || v > max) return false; }
      else if (t && !String(v ?? "").toLowerCase().includes(t)) return false;
    }
    return true;
  });
}
