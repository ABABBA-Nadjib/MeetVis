import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";
import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { WebSocketServer } from "ws";
import { AccessToken, RoomServiceClient, TokenVerifier, TrackSource } from "livekit-server-sdk";
import { createStore } from "./store.js";
import { applyMessage, emptyWorkspace } from "./workspace.js";
import { Throttle, cleanText, hashPassword, hashToken, newToken, normalizeEmail, parseCookies, passwordProblem, serializeCookie, validateSignup, verifyPassword } from "./authlib.js";
import { sendResetEmail } from "./mailer.js";

const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
  console.error("Missing LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET in server/.env");
  process.exit(1);
}
const rooms = new RoomServiceClient(LIVEKIT_URL.replace(/^wss?:/, "https:"), LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
const verifier = new TokenVerifier(LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
const store = await createStore(process.env.DATABASE_URL);

const sha = (s) => crypto.createHash("sha256").update(s).digest();
const newId = () => crypto.randomBytes(9).toString("base64url"); // 72 bits
const ID_RE = /^[A-Za-z0-9_-]{12}$/;
const cleanName = (v) => {
  const n = typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").trim() : "";
  return n.length >= 1 && n.length <= 40 ? n : null;
};
async function isHost(id, key) {
  const m = await store.getMeeting(id);
  return !!m && typeof key === "string" && crypto.timingSafeEqual(sha(key), Buffer.from(m.hostKeyHash));
}
async function makeToken(id, name, role) {
  const identity = `${role}-${crypto.randomUUID()}`;
  const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity, name, ttl: "4h", metadata: JSON.stringify({ role }) });
  at.addGrant({ room: id, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, roomAdmin: role === "host" });
  return { token: await at.toJwt(), url: LIVEKIT_URL, identity };
}
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, "../../client/dist");
app.use(helmet());
if (process.env.TRUST_PROXY) app.set("trust proxy", 1);
app.use(cors({ origin: (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(","), credentials: true }));
app.use(express.json({ limit: "20kb" }));
app.use("/api", rateLimit({ windowMs: 60000, limit: 60, standardHeaders: true, legacyHeaders: false }));

// ---- Sessions: opaque random token in an HttpOnly cookie; only its SHA-256 hash is stored server-side ----
const COOKIE = "mv_session", SESSION_MS = 7 * 86400000;
const secureCookie = process.env.COOKIE_SECURE === "1" || process.env.NODE_ENV === "production";
const allowedOrigins = new Set((process.env.CLIENT_ORIGIN || "http://localhost:5173").split(","));
app.use("/api", (req, res, next) => { // CSRF defence in depth (cookie is also SameSite=Lax): block cross-site state-changing requests
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const o = req.get("origin");
  if (!o) return next();
  try { if (allowedOrigins.has(o) || new URL(o).host === req.get("host")) return next(); } catch {}
  res.status(403).json({ error: "Cross-site request blocked." });
});
app.use(wrap(async (req, _res, next) => {
  const t = parseCookies(req.headers.cookie || "")[COOKIE];
  req.user = t ? await store.getSession(hashToken(t)) : null;
  next();
}));
async function startSession(res, userId) {
  const token = newToken();
  await store.createSession(hashToken(token), userId, new Date(Date.now() + SESSION_MS));
  res.setHeader("Set-Cookie", serializeCookie(COOKIE, token, { maxAge: SESSION_MS / 1000, secure: secureCookie }));
}
async function isOwner(req, id) {
  const m = await store.getMeeting(id);
  return !!(req.user && m?.ownerId && m.ownerId === req.user.id);
}
app.get("/api/health", (_q, r) => r.json({ ok: true, storage: store.kind }));

app.post("/api/meetings", wrap(async (req, res) => {
  const name = cleanName(req.body?.name) || (req.user && cleanName(req.user.name));
  if (!name) return res.status(400).json({ error: "Please enter a display name (1-40 characters)." });
  const id = newId(), hostKey = crypto.randomBytes(24).toString("base64url");
  await store.createMeeting(id, sha(hostKey), req.user?.id ?? null, req.user ? "Instant meeting" : null);
  res.status(201).json({ id, hostKey, ...(await makeToken(id, name, "host")) });
}));

app.post("/api/meetings/:id/join", wrap(async (req, res) => {
  const { id } = req.params, name = cleanName(req.body?.name) || (req.user && cleanName(req.user.name));
  if (!ID_RE.test(id) || !(await store.getMeeting(id))) return res.status(404).json({ error: "Meeting not found. Check the code or link." });
  if (!name) return res.status(400).json({ error: "Please enter a display name (1-40 characters)." });
  const host = (await isHost(id, req.body?.hostKey)) || (await isOwner(req, id)); // owners are hosts on any device
  res.json(await makeToken(id, name, host ? "host" : "participant"));
}));

const hostGuard = wrap(async (req, res, next) => {
  const { id } = req.params;
  if (!ID_RE.test(id) || !((await isHost(id, req.get("x-host-key"))) || (await isOwner(req, id)))) return res.status(403).json({ error: "Host permission required." });
  if (typeof req.body?.identity !== "string" || req.body.identity.length > 80) return res.status(400).json({ error: "Invalid participant." });
  next();
});
app.post("/api/meetings/:id/mute", hostGuard, wrap(async (req, res) => {
  try {
    const p = await rooms.getParticipant(req.params.id, req.body.identity);
    for (const t of p.tracks) if (t.source === TrackSource.MICROPHONE && !t.muted) await rooms.mutePublishedTrack(req.params.id, p.identity, t.sid, true);
    res.json({ ok: true });
  } catch { res.status(404).json({ error: "Participant not found." }); }
}));
app.post("/api/meetings/:id/remove", hostGuard, wrap(async (req, res) => {
  try { await rooms.removeParticipant(req.params.id, req.body.identity); res.json({ ok: true }); }
  catch { res.status(404).json({ error: "Participant not found." }); }
}));
// ---- Authentication ----
const authLimiter = rateLimit({ windowMs: 15 * 60000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: "Too many attempts. Please try again later." } });
const loginThrottle = new Throttle(5, 15 * 60000), forgotThrottle = new Throttle(3, 3600000);
const DUMMY_HASH = await hashPassword("dummy-password-for-timing-equalisation-1");
const appUrl = () => (process.env.APP_URL || (process.env.CLIENT_ORIGIN || "http://localhost:5173").split(",")[0]).replace(/\/$/, "");

app.post("/api/auth/signup", authLimiter, wrap(async (req, res) => {
  const v = validateSignup(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  try {
    const user = await store.createUser({ id: crypto.randomUUID(), name: v.name, email: v.email, passwordHash: await hashPassword(v.password) });
    await startSession(res, user.id);
    res.status(201).json({ user });
  } catch (e) {
    if (e.code === "EMAIL_TAKEN") return res.status(409).json({ error: "An account with this email already exists. Try logging in." });
    throw e;
  }
}));

app.post("/api/auth/login", authLimiter, wrap(async (req, res) => {
  const email = normalizeEmail(req.body?.email), pw = typeof req.body?.password === "string" ? req.body.password : "";
  const key = email + "|" + req.ip;
  if (loginThrottle.blocked(key)) return res.status(429).json({ error: "Too many failed attempts. Please try again in 15 minutes." });
  const user = email ? await store.getUserByEmail(email) : null;
  const ok = await verifyPassword(pw.slice(0, 128), user ? user.passwordHash : DUMMY_HASH); // same work whether or not the account exists
  if (!user || !ok) { loginThrottle.hit(key); return res.status(401).json({ error: "Incorrect email or password." }); }
  loginThrottle.reset(key);
  await startSession(res, user.id);
  res.json({ user: { id: user.id, name: user.name, email: user.email } });
}));

app.post("/api/auth/logout", wrap(async (req, res) => {
  const t = parseCookies(req.headers.cookie || "")[COOKIE];
  if (t) await store.deleteSession(hashToken(t));
  res.setHeader("Set-Cookie", serializeCookie(COOKIE, "", { maxAge: 0, secure: secureCookie }));
  res.json({ ok: true });
}));

app.get("/api/auth/me", (req, res) => res.json({ user: req.user }));

// Always answers the same way so the endpoint cannot be used to discover which emails have accounts.
app.post("/api/auth/forgot", authLimiter, wrap(async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const generic = { message: "If an account exists for that email, we have sent a password reset link." };
  if (!email || forgotThrottle.blocked(email)) return res.json(generic);
  forgotThrottle.hit(email);
  const user = await store.getUserByEmail(email);
  if (user) {
    const token = newToken();
    await store.createResetToken(hashToken(token), user.id, new Date(Date.now() + 30 * 60000));
    sendResetEmail(user.email, `${appUrl()}/reset?token=${token}`).catch((e) => console.error("reset email failed:", e.message));
  }
  res.json(generic);
}));

app.post("/api/auth/reset", authLimiter, wrap(async (req, res) => {
  const { token, password } = req.body || {};
  if (typeof token !== "string" || token.length > 100) return res.status(400).json({ error: "This reset link is invalid or has expired." });
  const pe = passwordProblem(password);
  if (pe) return res.status(400).json({ error: pe });
  const userId = await store.consumeResetToken(hashToken(token)); // atomic, single use, 30-minute expiry
  if (!userId) return res.status(400).json({ error: "This reset link is invalid or has expired." });
  await store.updatePassword(userId, await hashPassword(password));
  await store.deleteUserSessions(userId); // sign out everywhere
  res.json({ ok: true });
}));

// ---- Dashboard: meetings owned by the signed-in user ----
const needUser = (req, res, next) => (req.user ? next() : res.status(401).json({ error: "Please sign in to continue." }));
app.get("/api/my/meetings", needUser, wrap(async (req, res) => res.json({ meetings: await store.listMeetings(req.user.id) })));
app.post("/api/my/meetings", needUser, wrap(async (req, res) => {
  const title = cleanText(req.body?.title, 80);
  if (!title) return res.status(400).json({ error: "Please enter a meeting title (1-80 characters)." });
  if ((await store.listMeetings(req.user.id)).length >= 50) return res.status(400).json({ error: "You have reached the limit of 50 meetings. Delete one first." });
  const id = newId();
  await store.createMeeting(id, sha(crypto.randomBytes(24)), req.user.id, title);
  res.status(201).json({ meeting: { id, title, createdAt: new Date().toISOString() } });
}));
app.patch("/api/my/meetings/:id", needUser, wrap(async (req, res) => {
  const title = cleanText(req.body?.title, 80);
  if (!title) return res.status(400).json({ error: "Please enter a meeting title (1-80 characters)." });
  if (!ID_RE.test(req.params.id) || !(await store.renameMeeting(req.params.id, req.user.id, title))) return res.status(404).json({ error: "Meeting not found." });
  res.json({ ok: true });
}));
app.delete("/api/my/meetings/:id", needUser, wrap(async (req, res) => {
  if (!ID_RE.test(req.params.id) || !(await store.deleteMeeting(req.params.id, req.user.id))) return res.status(404).json({ error: "Meeting not found." });
  rooms.deleteRoom(req.params.id).catch(() => {}); // disconnect anyone still inside
  res.json({ ok: true });
}));
// Serve the React frontend
app.use(express.static(clientDist));



 // Serve the React frontend
app.use(express.static(clientDist));

// React SPA fallback
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return next();
  }

  if (req.path.startsWith("/api/")) {
    return next();
  }

  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) next(err);
  });
});

app.use((err, _q, res, _n) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error." });
});

// ---- Real-time workspace sync (WebSocket). Auth = the LiveKit join token issued by this server. ----
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 8 * 1024 * 1024 });
const live = new Map(); // meetingId -> { ws, clients:Set, timer }
async function getRoom(id) {
  let r = live.get(id);
  if (!r) { r = { ws: (await store.loadWorkspace(id)) || emptyWorkspace(), clients: new Set(), timer: null }; live.set(id, r); }
  return r;
}
const flush = (id, r) => { clearTimeout(r.timer); return store.saveWorkspace(id, r.ws).catch((e) => console.error("workspace save failed:", e.message)); };

wss.on("connection", async (sock, req) => {
  let claims;
  try { claims = await verifier.verify(new URL(req.url, "http://x").searchParams.get("token") || ""); }
  catch { return sock.close(4401, "unauthorized"); }
  const id = claims.video?.room;
  if (!id || !(await store.getMeeting(id))) return sock.close(4404, "meeting not found");
  let role = ""; try { role = JSON.parse(claims.metadata || "{}").role; } catch {}
  const host = role === "host";
  const room = await getRoom(id);
  room.clients.add(sock);
  sock.send(JSON.stringify({ type: "state", state: room.ws })); // late joiners receive the full current state
  let n = 0; const rl = setInterval(() => (n = 0), 10000);
  sock.on("message", (data) => {
    if (++n > 40) return sock.close(4429, "too many messages");
    try {
      let msg; try { msg = JSON.parse(data.toString()); } catch { throw new Error("Invalid message."); }
      const { ws, out } = applyMessage(room.ws, msg, host);
      room.ws = ws;
      clearTimeout(room.timer); room.timer = setTimeout(() => flush(id, room), 500);
      for (const c of room.clients) if (c !== sock && c.readyState === 1) c.send(JSON.stringify(out));
    } catch (e) { sock.send(JSON.stringify({ type: "error", message: e.message })); }
  });
  sock.on("close", () => {
    clearInterval(rl); room.clients.delete(sock);
    if (!room.clients.size) flush(id, room).then(() => { if (!room.clients.size) live.delete(id); });
  });
});

const port = process.env.PORT || 3001;
server.listen(port, () => console.log(`MeetViz server on :${port} (storage: ${store.kind})`));
