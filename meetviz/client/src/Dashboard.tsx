import { useEffect, useRef, useState } from "react";
import { MeetingItem, User, createOwned, deleteMeeting, joinMeeting, listMeetings, renameMeeting } from "./api";
import { meetingCode } from "./Home";
import type { Nav, Session } from "./App";
import Icon, { IconName } from "./Icon";
import Prefs from "./Prefs";
import { useT } from "./i18n";

export default function Dashboard({ user, nav, onEnter, onLogout }: { user: User; nav: Nav; onEnter: (s: Session) => void; onLogout: () => void }) {
  const { t, lang } = useT();
  const [items, setItems] = useState<MeetingItem[] | null>(null);
  const [title, setTitle] = useState(""), [code, setCode] = useState("");
  const [err, setErr] = useState(""), [note, setNote] = useState("");
  const [editing, setEditing] = useState<string | null>(null), [draft, setDraft] = useState("");
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null), codeRef = useRef<HTMLInputElement>(null);

  const guard = async (fn: () => Promise<void>) => { setErr(""); try { await fn(); } catch (e) { setErr((e as Error).message); } };
  const load = () => guard(async () => setItems((await listMeetings()).meetings));
  useEffect(() => { load(); }, []);

  const create = () => guard(async () => {
    const { meeting } = await createOwned(title);
    setItems((l) => [meeting, ...(l || [])]); setTitle("");
  });
  const start = (id: string) => guard(async () => onEnter({ id, res: await joinMeeting(id, user.name) })); // owner is recognised server-side as host
  const joinByCode = () => guard(async () => {
    const id = meetingCode(code); if (!id) throw new Error("Enter a valid meeting code or invitation link.");
    onEnter({ id, res: await joinMeeting(id, user.name) });
  });
  const copy = async (id: string) => {
    const url = `${location.origin}/m/${id}`;
    try { await navigator.clipboard.writeText(url); setNote("Invitation link copied."); } catch { prompt("Copy this link:", url); }
    setTimeout(() => setNote(""), 2000);
  };
  const rename = (id: string) => guard(async () => {
    await renameMeeting(id, draft); setItems((l) => l!.map((m) => (m.id === id ? { ...m, title: draft.trim() } : m))); setEditing(null);
  });
  const remove = (id: string) => guard(async () => { await deleteMeeting(id); setItems((l) => l!.filter((m) => m.id !== id)); setConfirmDel(null); });

  const locale = lang === "ar" ? "ar" : undefined;
  const week = items ? items.filter((m) => Date.now() - new Date(m.createdAt).getTime() < 7 * 864e5).length : 0;
  const stats: [IconName, string, string | number][] = [
    ["video2", "Total meetings", items?.length ?? 0],
    ["calendar", "Created this week", week],
    ["clock", "Latest meeting", items?.[0] ? new Date(items[0].createdAt).toLocaleDateString(locale) : t("None yet")],
  ];
  const nav_: [IconName, string, () => void, boolean?][] = [
    ["layout", "Overview", () => window.scrollTo({ top: 0, behavior: "smooth" }), true],
    ["plus", "New meeting", () => titleRef.current?.focus()],
    ["link", "Join with a code", () => codeRef.current?.focus()],
    ["home", "Guest home", () => nav("/")],
  ];

  return (
    <div className="shell">
      <aside className="side">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); nav("/"); }}>Meet<span>Viz</span></a>
        {nav_.map(([ic, label, fn, active]) => <button key={label} className={"navbtn" + (active ? " active" : "")} onClick={fn}><Icon name={ic} size={18} />{t(label)}</button>)}
        <div className="usercard">
          <span className="avatar-sm">{user.name.charAt(0).toUpperCase()}</span>
          <div><b>{user.name}</b><small className="muted">{user.email}</small></div>
          <button className="icon-btn" onClick={onLogout} aria-label={t("Log out")} title={t("Log out")}><Icon name="logout" size={16} /></button>
        </div>
      </aside>
      <div>
        <div className="mobile-bar">
          <a className="brand" href="/" onClick={(e) => { e.preventDefault(); nav("/"); }}>Meet<span>Viz</span></a><span className="spacer" />
          <Prefs /><button className="icon-btn" onClick={onLogout} aria-label={t("Log out")}><Icon name="logout" size={16} /></button>
        </div>
        <main className="main">
          <div className="main-head">
            <div><h2>{t("Hello, {name}", { name: user.name.split(" ")[0] })}</h2>
              <p className="muted">{t("Create meetings, share their links, and start them whenever you are ready.")}</p></div>
            <div className="desk-prefs"><Prefs /></div>
          </div>
          {err && <p className="error" role="alert">{t(err)}</p>}
          {note && <p className="success" role="status">{t(note)}</p>}
          <div className="stats">{stats.map(([ic, label, val]) => <div className="stat" key={label}><span className="ico"><Icon name={ic} size={22} /></span><div><b>{val}</b><span>{t(label)}</span></div></div>)}</div>
          <div className="dash-grid">
            <section className="card">
              <h3>{t("New meeting")}</h3>
              <input ref={titleRef} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={t("Meeting title, e.g. Weekly project sync")} onKeyDown={(e) => e.key === "Enter" && title.trim() && create()} />
              <button className="primary" disabled={!title.trim()} onClick={create}><Icon name="plus" size={16} />{t("Create meeting")}</button>
            </section>
            <section className="card">
              <h3>{t("Join with a code")}</h3>
              <input ref={codeRef} value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("Meeting code or invitation link")} />
              <button disabled={!code.trim()} onClick={joinByCode}><Icon name="link" size={16} />{t("Join meeting")}</button>
            </section>
          </div>
          <h3>{t("Your meetings")}</h3>
          {items === null ? <p className="muted">{t("Loading…")}</p> : items.length === 0 ? <p className="empty">{t("You have no meetings yet. Create your first one above.")}</p> : (
            <ul className="meetings">
              {items.map((m) => (
                <li key={m.id} className="meeting">
                  <div className="info">
                    {editing === m.id ? (
                      <span className="edit"><input value={draft} maxLength={80} autoFocus onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && draft.trim() && rename(m.id)} />
                        <button className="primary" disabled={!draft.trim()} onClick={() => rename(m.id)}>{t("Save")}</button><button className="ghost" onClick={() => setEditing(null)}>{t("Cancel")}</button></span>
                    ) : <b>{m.title || t("Untitled meeting")}</b>}
                    <div className="meta"><span><Icon name="link" size={13} />{t("Code")} {m.id}</span><span><Icon name="calendar" size={13} />{new Date(m.createdAt).toLocaleString(locale)}</span></div>
                  </div>
                  <div className="actions">
                    <button className="primary" onClick={() => start(m.id)}><Icon name="play" size={14} />{t("Start")}</button>
                    <button onClick={() => copy(m.id)}><Icon name="copy" size={14} />{t("Copy link")}</button>
                    <button onClick={() => { setEditing(m.id); setDraft(m.title || ""); }}><Icon name="pencil" size={14} />{t("Rename")}</button>
                    {confirmDel === m.id ? <><button className="danger" onClick={() => remove(m.id)}>{t("Confirm delete")}</button><button className="ghost" onClick={() => setConfirmDel(null)}>{t("Cancel")}</button></>
                      : <button className="ghost" onClick={() => setConfirmDel(m.id)}><Icon name="trash" size={14} />{t("Delete")}</button>}
                  </div>
                </li>))}
            </ul>)}
        </main>
      </div>
    </div>
  );
}
