import { useState } from "react";
import { createMeeting, joinMeeting, User } from "./api";
import type { Nav, Session } from "./App";
import Icon from "./Icon";
import Prefs from "./Prefs";
import { useT } from "./i18n";

export function TopBar({ user, nav, onLogout }: { user: User | null; nav: Nav; onLogout: () => void }) {
  const { t } = useT();
  return (
    <header className="topbar">
      <a className="brand" href="/" onClick={(e) => { e.preventDefault(); nav("/"); }}>Meet<span>Viz</span></a>
      <nav>
        <Prefs />
        {user ? <>
          <button onClick={() => nav("/dashboard")}><Icon name="layout" size={16} />{t("Dashboard")}</button>
          <button className="ghost" onClick={onLogout}><Icon name="logout" size={16} />{t("Log out")}</button>
        </> : <>
          <button className="ghost" onClick={() => nav("/login")}>{t("Log in")}</button>
          <button className="primary" onClick={() => nav("/signup")}>{t("Sign up")}</button>
        </>}
      </nav>
    </header>
  );
}

export const meetingCode = (s: string) => { const m = s.trim().match(/([A-Za-z0-9_-]{12})\/?$/); return m ? m[1] : ""; };

export default function Home({ user, nav, onEnter, onLogout, initialCode }: { user: User | null; nav: Nav; onEnter: (s: Session) => void; onLogout: () => void; initialCode: string }) {
  const { t } = useT();
  const [name, setName] = useState(user?.name || localStorage.getItem("mv-name") || "");
  const [code, setCode] = useState(initialCode);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setErr(""); setBusy(true);
    try { localStorage.setItem("mv-name", name.trim()); await fn(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }
  const create = () => run(async () => {
    const res = await createMeeting(name);
    sessionStorage.setItem("hostKey:" + res.id, res.hostKey!);
    onEnter({ id: res.id!, res, hostKey: res.hostKey });
  });
  const join = () => run(async () => {
    const id = meetingCode(code);
    if (!id) throw new Error("Enter a valid meeting code or invitation link.");
    const hostKey = sessionStorage.getItem("hostKey:" + id) || undefined;
    onEnter({ id, res: await joinMeeting(id, name, hostKey), hostKey });
  });

  return (
    <div className="page">
      <TopBar user={user} nav={nav} onLogout={onLogout} />
      <main className="home">
        <h1>Meet<span>Viz</span></h1>
        <p className="sub">{t("Premium video meetings with live data visualization.")}{user ? "" : " " + t("Join as a guest in seconds. No account needed.")}</p>
        <div className="chips">
          {([["video", "HD video & audio"], ["screen", "Screen sharing"], ["table", "Virtual table"], ["sparkles", "AI effects"], ["chart", "Live dashboards"]] as const).map(([i, l]) =>
            <span className="chip" key={l}><Icon name={i} size={14} />{t(l)}</span>)}
        </div>
        <div className="card">
          <label>{t("Your display name")}
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={t("e.g. Sara Ahmed")} autoComplete="name" />
          </label>
          <button className="primary" disabled={busy || !name.trim()} onClick={create}><Icon name="video2" size={18} />{user ? t("Start an instant meeting") : t("Create new meeting as guest")}</button>
          <div className="or">{t("or join with a code or link")}</div>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("Meeting code or invitation link")} />
          <button disabled={busy || !name.trim() || !code.trim()} onClick={join}><Icon name="link" size={16} />{t("Join meeting")}</button>
          {err && <p className="error" role="alert">{t(err)}</p>}
        </div>
        {!user && <p className="muted">{t("Want to save and manage your meetings?")} <a href="/signup" onClick={(e) => { e.preventDefault(); nav("/signup"); }}>{t("Create a free account")}</a></p>}
      </main>
    </div>
  );
}
