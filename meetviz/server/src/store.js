import { readFileSync } from "node:fs";
const TTL_MS = 12 * 3600 * 1000; // guest meetings expire; meetings owned by an account persist until deleted
const emailTaken = () => Object.assign(new Error("Email already registered"), { code: "EMAIL_TAKEN" });

/** Storage abstraction: PostgreSQL when DATABASE_URL is set, otherwise in-memory (same interface). */
export async function createStore(databaseUrl) {
  if (!databaseUrl) {
    console.warn("DATABASE_URL not set: using in-memory storage (accounts and meetings are lost on restart).");
    const meetings = new Map(), workspaces = new Map(), users = new Map(), sessions = new Map(), resets = new Map();
    setInterval(() => { for (const [id, m] of meetings) if (!m.ownerId && Date.now() - m.createdAt > TTL_MS) { meetings.delete(id); workspaces.delete(id); } }, 600000).unref();
    const pub = (u) => u && { id: u.id, name: u.name, email: u.email };
    return {
      kind: "memory",
      async createUser(u) { if ([...users.values()].some((x) => x.email === u.email)) throw emailTaken(); users.set(u.id, { ...u }); return pub(u); },
      async getUserByEmail(email) { const u = [...users.values()].find((x) => x.email === email); return u ? { ...u } : null; },
      async createSession(hash, userId, expiresAt) { sessions.set(hash, { userId, expiresAt }); },
      async getSession(hash) { const s = sessions.get(hash); if (!s || s.expiresAt < new Date()) { sessions.delete(hash); return null; } return pub(users.get(s.userId)) || null; },
      async deleteSession(hash) { sessions.delete(hash); },
      async deleteUserSessions(userId) { for (const [h, s] of sessions) if (s.userId === userId) sessions.delete(h); },
      async createResetToken(hash, userId, expiresAt) { resets.set(hash, { userId, expiresAt, used: false }); },
      async consumeResetToken(hash) { const r = resets.get(hash); if (!r || r.used || r.expiresAt < new Date()) return null; r.used = true; return r.userId; },
      async updatePassword(userId, passwordHash) { const u = users.get(userId); if (u) u.passwordHash = passwordHash; },
      async createMeeting(id, hash, ownerId = null, title = null) { meetings.set(id, { hostKeyHash: hash, createdAt: Date.now(), ownerId, title }); },
      async getMeeting(id) { const m = meetings.get(id); return m ? { hostKeyHash: m.hostKeyHash, ownerId: m.ownerId, title: m.title } : null; },
      async listMeetings(ownerId) { return [...meetings].filter(([, m]) => m.ownerId === ownerId).map(([id, m]) => ({ id, title: m.title, createdAt: new Date(m.createdAt).toISOString() })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
      async renameMeeting(id, ownerId, title) { const m = meetings.get(id); if (!m || m.ownerId !== ownerId) return false; m.title = title; return true; },
      async deleteMeeting(id, ownerId) { const m = meetings.get(id); if (!m || m.ownerId !== ownerId) return false; meetings.delete(id); workspaces.delete(id); return true; },
      async loadWorkspace(id) { const w = workspaces.get(id); return w ? structuredClone(w) : null; },
      async saveWorkspace(id, w) { workspaces.set(id, structuredClone(w)); },
    };
  }
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: databaseUrl, ssl: process.env.PGSSL === "1" ? { rejectUnauthorized: false } : undefined });
  await pool.query(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const q = (s, p) => pool.query(s, p);
  return {
    kind: "postgres",
    async createUser(u) {
      try { await q("INSERT INTO users(id,name,email,password_hash) VALUES($1,$2,$3,$4)", [u.id, u.name, u.email, u.passwordHash]); }
      catch (e) { if (e.code === "23505") throw emailTaken(); throw e; }
      return { id: u.id, name: u.name, email: u.email };
    },
    async getUserByEmail(email) {
      const r = (await q("SELECT id,name,email,password_hash FROM users WHERE email=$1", [email])).rows[0];
      return r ? { id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash } : null;
    },
    async createSession(hash, userId, expiresAt) {
      await q("DELETE FROM sessions WHERE expires_at < now()");
      await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)", [hash, userId, expiresAt]);
    },
    async getSession(hash) {
      return (await q("SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()", [hash])).rows[0] || null;
    },
    async deleteSession(hash) { await q("DELETE FROM sessions WHERE token_hash=$1", [hash]); },
    async deleteUserSessions(userId) { await q("DELETE FROM sessions WHERE user_id=$1", [userId]); },
    async createResetToken(hash, userId, expiresAt) { await q("INSERT INTO reset_tokens(token_hash,user_id,expires_at) VALUES($1,$2,$3)", [hash, userId, expiresAt]); },
    async consumeResetToken(hash) {
      return (await q("UPDATE reset_tokens SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() RETURNING user_id", [hash])).rows[0]?.user_id || null;
    },
    async updatePassword(userId, h) { await q("UPDATE users SET password_hash=$2 WHERE id=$1", [userId, h]); },
    async createMeeting(id, hash, ownerId = null, title = null) { await q("INSERT INTO meetings(id,host_key_hash,owner_id,title) VALUES($1,$2,$3,$4)", [id, hash, ownerId, title]); },
    async getMeeting(id) {
      const r = (await q("SELECT host_key_hash,owner_id,title FROM meetings WHERE id=$1 AND (owner_id IS NOT NULL OR created_at > now() - interval '12 hours')", [id])).rows[0];
      return r ? { hostKeyHash: r.host_key_hash, ownerId: r.owner_id, title: r.title } : null;
    },
    async listMeetings(ownerId) {
      return (await q("SELECT id,title,created_at FROM meetings WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100", [ownerId])).rows.map((r) => ({ id: r.id, title: r.title, createdAt: r.created_at.toISOString() }));
    },
    async renameMeeting(id, ownerId, title) { return (await q("UPDATE meetings SET title=$3 WHERE id=$1 AND owner_id=$2", [id, ownerId, title])).rowCount > 0; },
    async deleteMeeting(id, ownerId) { return (await q("DELETE FROM meetings WHERE id=$1 AND owner_id=$2", [id, ownerId])).rowCount > 0; },
    async loadWorkspace(id) { return (await q("SELECT dataset,config,mode,version FROM workspaces WHERE meeting_id=$1", [id])).rows[0] || null; },
    async saveWorkspace(id, w) {
      await q("INSERT INTO workspaces(meeting_id,dataset,config,mode,version,updated_at) VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT (meeting_id) DO UPDATE SET dataset=$2,config=$3,mode=$4,version=$5,updated_at=now()",
        [id, JSON.stringify(w.dataset), JSON.stringify(w.config), w.mode, w.version]);
    },
  };
}
