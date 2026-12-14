import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { ConnectionState, LocalVideoTrack, Participant, Room, RoomEvent, Track, VideoPresets } from "livekit-client";
import { hostAction, JoinResult } from "./api";
import { Effects, EffectOptions } from "./effects";
import Workspace from "./viz/Workspace";
import Icon, { IconName } from "./Icon";
import Prefs from "./Prefs";
import { useT } from "./i18n";

const EVENTS = [
  RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished, RoomEvent.ActiveSpeakersChanged, RoomEvent.ConnectionStateChanged,
];
const roleOf = (p: Participant) => { try { return JSON.parse(p.metadata || "{}").role as string; } catch { return ""; } };

function Tile({ p, source, label }: { p: Participant; source: Track.Source; label: string }) {
  const v = useRef<HTMLVideoElement>(null);
  const a = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const vt = p.getTrackPublication(source)?.track;
    const at = !p.isLocal && source === Track.Source.Camera ? p.getTrackPublication(Track.Source.Microphone)?.track : undefined;
    if (vt && v.current) vt.attach(v.current);
    if (at && a.current) at.attach(a.current);
    return () => { if (vt && v.current) vt.detach(v.current); if (at && a.current) at.detach(a.current); };
  });
  const has = !!p.getTrackPublication(source)?.track && !p.getTrackPublication(source)?.isMuted;
  const screen = source === Track.Source.ScreenShare;
  return (
    <div className={"tile" + (p.isSpeaking ? " speaking" : "") + (screen ? " screen" : "")}>
      <video ref={v} autoPlay playsInline muted={p.isLocal} className={p.isLocal && source === Track.Source.Camera ? "mirror" : ""} style={{ display: has ? "block" : "none" }} />
      {!has && <div className="avatar">{(p.name || "?").charAt(0).toUpperCase()}</div>}
      <audio ref={a} autoPlay />
      <span className="label">{!screen && <Icon name={p.isMicrophoneEnabled ? "mic" : "micOff"} size={13} className={p.isMicrophoneEnabled ? "" : "muted-ic"} />}{label}</span>
    </div>
  );
}

function Preview({ p, empty }: { p: Participant; empty: string }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const t = p.getTrackPublication(Track.Source.Camera)?.track;
    if (t && v.current) t.attach(v.current);
    return () => { if (t && v.current) t.detach(v.current); };
  });
  const on = !!p.getTrackPublication(Track.Source.Camera)?.track && !p.getTrackPublication(Track.Source.Camera)?.isMuted;
  return <div className="preview"><video ref={v} autoPlay playsInline muted style={{ display: on ? "block" : "none" }} />{!on && <span>{empty}</span>}</div>;
}

function ToolBtn({ icon, label, onClick, state }: { icon: IconName; label: string; onClick: () => void; state?: "on" | "off" | "leave" }) {
  return <button className={"tb " + (state || "")} onClick={onClick} aria-label={label} title={label}><Icon name={icon} size={20} /><span>{label}</span></button>;
}

export default function Meeting({ id, join, hostKey, onLeave }: { id: string; join: JoinResult; hostKey?: string; onLeave: () => void }) {
  const [room] = useState(() => new Room({ adaptiveStream: true, dynacast: true, videoCaptureDefaults: { resolution: VideoPresets.h720 }, publishDefaults: { simulcast: true } }));
  const { t } = useT();
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const [state, setState] = useState<ConnectionState>(ConnectionState.Connecting);
  const [notice, setNotice] = useState("");
  const [fatal, setFatal] = useState("");
  const [secs, setSecs] = useState(0);
  const [copied, setCopied] = useState(false);
  const [panel, setPanel] = useState(false);
  const meRole = roleOf(room.localParticipant);
  const isHost = meRole === "host" || (!!hostKey && meRole !== "participant"); // account owners are hosts without a host key
  const [view, setView] = useState<"table" | "grid">(window.innerWidth < 700 ? "grid" : "table");
  const [fx, setFx] = useState<EffectOptions>({ bg: "none", color: "#1e3a8a", image: "", eye: false });
  const [fxStatus, setFxStatus] = useState("");
  const [fxOpen, setFxOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const fxRef = useRef(fx);
  const effects = useRef<Effects | null>(null);
  const applyFx = useCallback(async (o: EffectOptions) => {
    setFx(o); fxRef.current = o;
    const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack as LocalVideoTrack | undefined;
    if (!track) return; // applied automatically when the camera is turned on
    if (!effects.current) effects.current = new Effects(setFxStatus);
    effects.current.options = o;
    const on = o.bg !== "none" || o.eye;
    try {
      if (on && track.getProcessor() !== (effects.current as any)) await track.setProcessor(effects.current as any);
      if (!on && track.getProcessor()) { await track.stopProcessor(); setFxStatus(""); }
    } catch { setNotice("AI effects are not supported in this browser."); }
  }, [room]);

  useEffect(() => {
    EVENTS.forEach((e) => room.on(e as any, tick));
    room.on(RoomEvent.ConnectionStateChanged, setState);
    room.on(RoomEvent.LocalTrackPublished, (pub) => {
      if (pub.source === Track.Source.Camera && (fxRef.current.bg !== "none" || fxRef.current.eye)) applyFx(fxRef.current);
    });
    room.on(RoomEvent.Disconnected, (reason) => setFatal(reason === 5 ? "You were removed from the meeting by the host." : "You have been disconnected from the meeting."));
    room.on(RoomEvent.MediaDevicesError, () => setNotice("Camera or microphone is unavailable. Allow access in your browser settings."));
    let dead = false;
    (async () => {
      try {
        await room.connect(join.url, join.token);
        if (dead) return;
        try { await room.localParticipant.setMicrophoneEnabled(true); }
        catch { setNotice("Microphone permission denied. You can still join and listen."); }
        try { await room.localParticipant.setCameraEnabled(true); }
        catch { setNotice((n) => n || "Camera permission denied. Others will see your initial instead."); }
      } catch { setFatal("Could not connect to the meeting. Check your network and try again."); }
    })();
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => { dead = true; clearInterval(t); room.disconnect(); };
  }, []);

  const lp = room.localParticipant;
  const toggle = useCallback(async (kind: "mic" | "cam" | "screen") => {
    try {
      if (kind === "mic") await lp.setMicrophoneEnabled(!lp.isMicrophoneEnabled);
      if (kind === "cam") await lp.setCameraEnabled(!lp.isCameraEnabled);
      if (kind === "screen") await lp.setScreenShareEnabled(!lp.isScreenShareEnabled);
      setNotice("");
    } catch { setNotice(kind === "screen" ? "Screen sharing was cancelled or blocked." : "Permission denied for " + (kind === "mic" ? "microphone." : "camera.")); }
    tick();
  }, [lp]);

  const link = `${location.origin}/m/${id}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { prompt("Copy this link:", link); } };

  if (fatal) return <main className="home"><div className="prefs-slot"><Prefs /></div><div className="card"><h2>{t("Meeting ended")}</h2><p className="muted">{t(fatal)}</p><button className="primary" onClick={onLeave}><Icon name="home" size={16} />{t("Back to home")}</button></div></main>;

  const all = [lp, ...Array.from(room.remoteParticipants.values())];
  const shares = all.filter((p) => p.isScreenShareEnabled);
  // Same deterministic seat order on every client: host first, then by identity -> table is identical for all participants.
  const seats = [...all].sort((a, b) => (roleOf(b) === "host" ? 1 : 0) - (roleOf(a) === "host" ? 1 : 0) || a.identity.localeCompare(b.identity));
  const labelOf = (p: Participant) => (p.name || t("Guest")) + (p.isLocal ? " (" + t("You") + ")" : "") + (roleOf(p) === "host" ? " ★" : "");
  const screenLabel = (p: Participant) => t("{name}'s screen", { name: p.name || t("Guest") });
  const mm = String(Math.floor(secs / 60)).padStart(2, "0"), ss = String(secs % 60).padStart(2, "0");
  const statusText = t(state === ConnectionState.Connected ? "Connected" : state === ConnectionState.Reconnecting ? "Reconnecting…" : state === ConnectionState.Connecting ? "Connecting…" : "Disconnected");

  return (
    <div className="room">
      <header className="room-head">
        <span className="brand sm">Meet<span>Viz</span></span>
        <span className={"pill " + state}><i />{statusText}</span>
        <span className="chip"><Icon name="clock" size={14} />{mm}:{ss}</span>
        <button className="chip btnchip" onClick={copy} title={t("Copy invitation link")}><Icon name={copied ? "check" : "link"} size={14} />{id}<span className="hide-sm">{copied ? t("Copied") : t("Copy invitation link")}</span></button>
        <span className="spacer" />
        <Prefs />
        <button className={"chip btnchip" + (panel ? " on" : "")} onClick={() => setPanel(!panel)}><Icon name="users" size={14} />{all.length}<span className="hide-sm">{t("Participants")}</span></button>
      </header>
      {notice && <div className="banner" role="alert">{t(notice)}</div>}
      {state === ConnectionState.Reconnecting && <div className="banner">{t("Connection lost. Trying to reconnect…")}</div>}
      <div className={"stage" + (dataOpen ? " data" : "")}>
        {dataOpen && <Workspace token={join.token} isHost={isHost} />}
        {view === "grid" || dataOpen ? (
          <div className="grid">
            {shares.map((p) => <Tile key={p.identity + "s"} p={p} source={Track.Source.ScreenShare} label={screenLabel(p)} />)}
            {all.map((p) => <Tile key={p.identity} p={p} source={Track.Source.Camera} label={labelOf(p)} />)}
          </div>
        ) : (
          <div className="table-wrap" style={{ ["--w" as any]: seats.length <= 4 ? "24%" : seats.length <= 8 ? "19%" : "14%" }}>
            <div className="table-oval">
              {shares[0] ? <div className="table-screen"><Tile p={shares[0]} source={Track.Source.ScreenShare} label={screenLabel(shares[0])} /></div> : <span className="table-logo">MeetViz</span>}
            </div>
            {seats.map((p, i) => {
              const a = (2 * Math.PI * i) / seats.length + Math.PI / 2;
              return <div className="seat" key={p.identity} style={{ left: 50 + 37 * Math.cos(a) + "%", top: 50 + 35 * Math.sin(a) + "%" }}>
                <Tile p={p} source={Track.Source.Camera} label={labelOf(p)} /></div>;
            })}
          </div>
        )}
        {panel && (
          <aside className="drawer">
            <h3>{t("Participants")} ({all.length})</h3>
            {all.map((p) => (
              <div key={p.identity} className="prow">
                <span className="avatar-sm">{(p.name || "?").charAt(0).toUpperCase()}</span>
                <span className="nm"><b>{p.name || t("Guest")}{p.isLocal ? " (" + t("You") + ")" : ""}</b>{roleOf(p) === "host" && <small><Icon name="crown" size={12} />{t("Host")}</small>}</span>
                {isHost && !p.isLocal && <>
                  <button onClick={() => hostAction(id, hostKey || "", "mute", p.identity).catch((e) => setNotice(e.message))} title={t("Mute")} aria-label={t("Mute")}><Icon name="micOff" size={15} /></button>
                  <button className="danger" onClick={() => hostAction(id, hostKey || "", "remove", p.identity).catch((e) => setNotice(e.message))} title={t("Remove")} aria-label={t("Remove")}><Icon name="x" size={15} /></button>
                </>}
              </div>
            ))}
          </aside>
        )}
      </div>
      {fxOpen && (
        <div className="fx">
          <h3><Icon name="sparkles" size={18} />{t("AI effects")}</h3>
          <div className="fx-sec"><b>{t("Live preview")}</b><Preview p={lp} empty={t("Turn on your camera to preview effects")} /></div>
          <div className="fx-sec"><b>{t("Background")}</b>
            <div className="seg" role="radiogroup" aria-label={t("Background")}>
              {([["none", "eyeOff", "None"], ["blur", "droplet", "Blur"], ["color", "layout", "Solid color"], ["image", "image", "Image"]] as [EffectOptions["bg"], IconName, string][]).map(([k, ic, l]) =>
                <button key={k} role="radio" aria-checked={fx.bg === k} className={fx.bg === k ? "on" : ""} onClick={() => applyFx({ ...fx, bg: k })}><Icon name={ic} size={16} />{t(l)}</button>)}
            </div>
            {fx.bg === "color" && <input type="color" value={fx.color} onChange={(e) => applyFx({ ...fx, color: e.target.value })} />}
            {fx.bg === "image" && <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) applyFx({ ...fx, image: URL.createObjectURL(f) }); }} />}
          </div>
          <div className="switch-row">
            <div><b>{t("Eye-contact correction")}</b><p>{t("Keeps your gaze toward the camera while you read the screen.")}</p></div>
            <button type="button" role="switch" aria-checked={fx.eye} className={"switch" + (fx.eye ? " on" : "")} onClick={() => applyFx({ ...fx, eye: !fx.eye })}><i /></button>
          </div>
          <span className={"pill " + (fxStatus.startsWith("Active") ? "connected" : fxStatus ? "connecting" : "")}><i />{t("Status")}: {t(fxStatus || ((fx.bg !== "none" || fx.eye) && !lp.isCameraEnabled ? "Turn the camera on" : "Off"))}</span>
        </div>)}
      <footer className="toolbar">
        <ToolBtn icon={lp.isMicrophoneEnabled ? "mic" : "micOff"} label={lp.isMicrophoneEnabled ? t("Mute") : t("Unmute")} state={lp.isMicrophoneEnabled ? undefined : "off"} onClick={() => toggle("mic")} />
        <ToolBtn icon={lp.isCameraEnabled ? "video" : "videoOff"} label={lp.isCameraEnabled ? t("Camera off") : t("Camera on")} state={lp.isCameraEnabled ? undefined : "off"} onClick={() => toggle("cam")} />
        <ToolBtn icon="screen" label={lp.isScreenShareEnabled ? t("Stop sharing") : t("Share screen")} state={lp.isScreenShareEnabled ? "on" : undefined} onClick={() => toggle("screen")} />
        <ToolBtn icon={view === "table" ? "grid" : "table"} label={view === "table" ? t("Grid view") : t("Table view")} onClick={() => setView(view === "table" ? "grid" : "table")} />
        <ToolBtn icon="chart" label={t("Data")} state={dataOpen ? "on" : undefined} onClick={() => setDataOpen(!dataOpen)} />
        <ToolBtn icon="sparkles" label={t("AI effects")} state={fxOpen ? "on" : undefined} onClick={() => setFxOpen(!fxOpen)} />
        <ToolBtn icon="leave" label={t("Leave")} state="leave" onClick={() => { room.disconnect(); onLeave(); }} />
      </footer>
    </div>
  );
}
