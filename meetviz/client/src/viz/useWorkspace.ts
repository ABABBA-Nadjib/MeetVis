import { useCallback, useEffect, useRef, useState } from "react";
import { Config, Dataset } from "./parse";

export interface WS { dataset: Dataset | null; config: Config; mode: "host" | "everyone"; version: number }

/** WebSocket client with automatic reconnect. On every (re)connect the server sends the full state, so late joiners catch up. */
export function useWorkspace(token: string) {
  const [state, setState] = useState<WS | null>(null);
  const [status, setStatus] = useState("connecting");
  const [err, setErr] = useState("");
  const sock = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false, retry = 0, timer: ReturnType<typeof setTimeout>;
    const connect = () => {
      // In production the API server is hosted separately from the Vercel frontend.
      // Locally, Vite proxies /ws to the Express server on port 3001.
      const configuredWsOrigin = import.meta.env.VITE_WS_URL?.replace(/\/+$/, "");
      const wsOrigin = configuredWsOrigin || `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;
      const ws = new WebSocket(`${wsOrigin}/ws?token=${encodeURIComponent(token)}`);
      sock.current = ws;
      ws.onopen = () => { retry = 0; setStatus("live"); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "state") setState(m.state);
        else if (m.type === "dataset") setState((s) => s && { ...s, dataset: m.dataset, config: m.config });
        else if (m.type === "config") setState((s) => s && { ...s, config: m.config });
        else if (m.type === "mode") setState((s) => s && { ...s, mode: m.mode });
        else if (m.type === "error") setErr(m.message);
      };
      ws.onclose = () => { if (closed) return; setStatus("reconnecting"); timer = setTimeout(connect, Math.min(1000 * 2 ** retry++, 10000)); };
    };
    connect();
    return () => { closed = true; clearTimeout(timer); sock.current?.close(); };
  }, [token]);

  const send = useCallback((m: unknown) => {
    if (sock.current?.readyState === 1) sock.current.send(JSON.stringify(m));
    else setErr("Not connected. Your change was not sent.");
  }, []);
  return { state, status, err, setErr, setLocal: setState, send };
}
