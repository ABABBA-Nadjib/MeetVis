import { FormEvent, ReactNode, useState } from "react";
import { forgotPassword, login, resetPassword, signup, User } from "./api";
import type { Nav } from "./App";
import Prefs from "./Prefs";
import { useT } from "./i18n";

const Link = ({ nav, to, text }: { nav: Nav; to: string; text: string }) => { const { t } = useT(); return <a href={to} onClick={(e) => { e.preventDefault(); nav(to); }}>{t(text)}</a>; };

function strength(pw: string) {
  let s = 0;
  if (pw.length >= 10) s++; if (pw.length >= 14) s++;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) s++;
  return s;
}
export const pwProblem = (pw: string) =>
  pw.length < 10 ? "Use at least 10 characters." : !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ? "Include at least one letter and one number." : null;

function Shell({ title, subtitle, nav, children }: { title: string; subtitle: string; nav: Nav; children: ReactNode }) {
  const { t } = useT();
  return (
    <div className="auth">
      <aside className="auth-side">
        <a className="brand big" href="/" onClick={(e) => { e.preventDefault(); nav("/"); }}>Meet<span>Viz</span></a>
        <p>{t("Meetings, a shared table and live data dashboards in one place.")}</p>
        <ul><li>{t("HD video, audio and screen sharing")}</li><li>{t("AI background and eye-contact effects")}</li><li>{t("Interactive charts synced for everyone")}</li></ul>
      </aside>
      <main className="auth-main"><div className="prefs-slot"><Prefs /></div><div className="auth-card"><h2>{t(title)}</h2><p className="sub">{t(subtitle)}</p>{children}</div></main>
    </div>
  );
}

function Password({ label, value, onChange, autoComplete, meter }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; meter?: boolean }) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  const s = strength(value);
  return (
    <label>{t(label)}
      <span className="pw">
        <input type={show ? "text" : "password"} value={value} maxLength={128} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} required />
        <button type="button" className="ghost" onClick={() => setShow(!show)} aria-label={show ? t("Hide") : t("Show")}>{show ? t("Hide") : t("Show")}</button>
      </span>
      {meter && value && <span className="meter"><i className={"s" + s} style={{ width: s * 25 + "%" }} /><small>{t(["Too weak", "Weak", "Fair", "Good", "Strong"][s])}</small></span>}
    </label>
  );
}

function useSubmit(fn: () => Promise<void>) {
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent) => { e.preventDefault(); setErr(""); setBusy(true); try { await fn(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); } };
  return { err, busy, onSubmit };
}

export function Login({ nav, onAuthed }: { nav: Nav; onAuthed: (u: User) => void }) {
  const { t } = useT();
  const [email, setEmail] = useState(""), [pw, setPw] = useState("");
  const f = useSubmit(async () => onAuthed((await login(email, pw)).user));
  return (
    <Shell title="Welcome back" subtitle="Log in to manage your meetings." nav={nav}>
      <form onSubmit={f.onSubmit} className="form">
        <label>{t("Email")}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <Password label="Password" value={pw} onChange={setPw} autoComplete="current-password" />
        <div className="right"><Link nav={nav} to="/forgot" text="Forgot password?" /></div>
        {f.err && <p className="error" role="alert">{t(f.err)}</p>}
        <button className="primary" disabled={f.busy}>{f.busy ? t("Logging in…") : t("Log in")}</button>
      </form>
      <p className="muted">{t("New to MeetViz?")} <Link nav={nav} to="/signup" text="Create an account" /></p>
      <p className="muted">{t("Just joining a meeting?")} <Link nav={nav} to="/" text="Continue as guest" /></p>
    </Shell>
  );
}

export function Signup({ nav, onAuthed }: { nav: Nav; onAuthed: (u: User) => void }) {
  const { t } = useT();
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [pw, setPw] = useState("");
  const f = useSubmit(async () => {
    const p = pwProblem(pw); if (p) throw new Error(p);
    onAuthed((await signup(name, email, pw)).user);
  });
  return (
    <Shell title="Create your account" subtitle="Free. Takes less than a minute." nav={nav}>
      <form onSubmit={f.onSubmit} className="form">
        <label>{t("Full name")}<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoComplete="name" required /></label>
        <label>{t("Email")}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <Password label="Password" value={pw} onChange={setPw} autoComplete="new-password" meter />
        <small className="muted">{t("At least 10 characters, with a letter and a number.")}</small>
        {f.err && <p className="error" role="alert">{t(f.err)}</p>}
        <button className="primary" disabled={f.busy}>{f.busy ? t("Creating account…") : t("Sign up")}</button>
      </form>
      <p className="muted">{t("Already have an account?")} <Link nav={nav} to="/login" text="Log in" /></p>
    </Shell>
  );
}

export function Forgot({ nav }: { nav: Nav }) {
  const { t } = useT();
  const [email, setEmail] = useState(""), [done, setDone] = useState("");
  const f = useSubmit(async () => setDone((await forgotPassword(email)).message));
  return (
    <Shell title="Reset your password" subtitle="Enter your email and we will send you a reset link." nav={nav}>
      {done ? <p className="success" role="status">{t(done)}</p> : (
        <form onSubmit={f.onSubmit} className="form">
          <label>{t("Email")}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
          {f.err && <p className="error" role="alert">{t(f.err)}</p>}
          <button className="primary" disabled={f.busy}>{f.busy ? t("Sending…") : t("Send reset link")}</button>
        </form>)}
      <p className="muted"><Link nav={nav} to="/login" text="Back to log in" /></p>
    </Shell>
  );
}

export function Reset({ nav }: { nav: Nav }) {
  const { t } = useT();
  const token = new URLSearchParams(location.search).get("token") || "";
  const [pw, setPw] = useState(""), [done, setDone] = useState(false);
  const f = useSubmit(async () => { const p = pwProblem(pw); if (p) throw new Error(p); await resetPassword(token, pw); setDone(true); });
  return (
    <Shell title="Choose a new password" subtitle="Use at least 10 characters, with a letter and a number." nav={nav}>
      {!token ? <p className="error">{t("This reset link is invalid. Please request a new one.")}</p> : done ? (
        <><p className="success" role="status">{t("Your password has been changed. You can now log in.")}</p><button className="primary" onClick={() => nav("/login")}>{t("Go to log in")}</button></>
      ) : (
        <form onSubmit={f.onSubmit} className="form">
          <Password label="New password" value={pw} onChange={setPw} autoComplete="new-password" meter />
          {f.err && <p className="error" role="alert">{t(f.err)}</p>}
          <button className="primary" disabled={f.busy}>{f.busy ? t("Saving…") : t("Change password")}</button>
        </form>)}
      <p className="muted"><Link nav={nav} to="/forgot" text="Request a new link" /></p>
    </Shell>
  );
}
