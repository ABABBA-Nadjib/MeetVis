import { useCallback, useEffect, useState } from "react";
import Meeting from "./Meeting";
import Home from "./Home";
import Dashboard from "./Dashboard";
import { Forgot, Login, Reset, Signup } from "./Auth";
import { JoinResult, User, logout, me } from "./api";

export interface Session { id: string; res: JoinResult; hostKey?: string }
export type Nav = (path: string, replace?: boolean) => void;

function Redirect({ to, nav }: { to: string; nav: Nav }) { useEffect(() => nav(to, true), []); return null; }

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [loc, setLoc] = useState(location.pathname + location.search);
  const [session, setSession] = useState<Session | null>(null);

  const nav: Nav = useCallback((p, replace = false) => {
    if (replace) history.replaceState(null, "", p); else history.pushState(null, "", p);
    setLoc(p);
  }, []);
  useEffect(() => {
    const f = () => setLoc(location.pathname + location.search);
    addEventListener("popstate", f); return () => removeEventListener("popstate", f);
  }, []);
  useEffect(() => { me().then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);

  const doLogout = async () => { try { await logout(); } catch { /* cookie may already be gone */ } setUser(null); nav("/"); };
  const enter = (s: Session) => { history.pushState(null, "", "/m/" + s.id); setSession(s); };
  const authed = (u: User) => { setUser(u); nav("/dashboard"); };

  if (session) return <Meeting id={session.id} join={session.res} hostKey={session.hostKey} onLeave={() => { setSession(null); nav(user ? "/dashboard" : "/"); }} />;
  if (user === undefined) return <div className="splash">Loading…</div>;

  const path = loc.split("?")[0];
  if (path === "/login" || path === "/signup" || path === "/forgot") {
    if (user) return <Redirect to="/dashboard" nav={nav} />;
    return path === "/login" ? <Login nav={nav} onAuthed={authed} /> : path === "/signup" ? <Signup nav={nav} onAuthed={authed} /> : <Forgot nav={nav} />;
  }
  if (path === "/reset") return <Reset nav={nav} />;
  if (path === "/dashboard") return user ? <Dashboard user={user} nav={nav} onEnter={enter} onLogout={doLogout} /> : <Redirect to="/login" nav={nav} />;
  return <Home user={user} nav={nav} onEnter={enter} onLogout={doLogout} initialCode={path.startsWith("/m/") ? path.slice(3).replace(/\/$/, "") : ""} />;
}
