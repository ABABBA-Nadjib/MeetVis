// Pure authentication helpers (no third-party dependencies, unit-tested).
import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);
const N = 32768, R = 8, P = 1, KEYLEN = 64, MAXMEM = 128 * 1024 * 1024;

/** scrypt$N$r$p$salt$hash — parameters are stored so they can be raised later without breaking old hashes. */
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(pw, salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return ["scrypt", N, R, P, salt.toString("base64"), h.toString("base64")].join("$");
}
export async function verifyPassword(pw, stored) {
  try {
    const [alg, n, r, p, s, h] = String(stored).split("$");
    if (alg !== "scrypt") return false;
    const expected = Buffer.from(h, "base64");
    const got = await scrypt(pw, Buffer.from(s, "base64"), expected.length, { N: +n, r: +r, p: +p, maxmem: MAXMEM });
    return crypto.timingSafeEqual(got, expected);
  } catch { return false; }
}

const COMMON = new Set(["password123", "1234567890", "qwertyuiop1", "password1234", "iloveyou123", "admin12345", "welcome1234", "letmein1234"]);
export const normalizeEmail = (e) => (typeof e === "string" ? e.trim().toLowerCase() : "");
export const isEmail = (e) => e.length <= 254 && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(e);
export const cleanText = (v, max) => {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim() : "";
  return s.length >= 1 && s.length <= max ? s : null;
};
export function passwordProblem(pw, email = "") {
  if (typeof pw !== "string") return "Password is required.";
  if (pw.length < 10) return "Password must be at least 10 characters.";
  if (pw.length > 128) return "Password must be at most 128 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Password must contain at least one letter and one number.";
  if (COMMON.has(pw.toLowerCase()) || (email && pw.toLowerCase() === email)) return "Please choose a less predictable password.";
  return null;
}
export function validateSignup(b) {
  const name = cleanText(b?.name, 60), email = normalizeEmail(b?.email);
  if (!name) return { error: "Please enter your name (1-60 characters)." };
  if (!isEmail(email)) return { error: "Please enter a valid email address." };
  const pe = passwordProblem(b?.password, email);
  if (pe) return { error: pe };
  return { name, email, password: b.password };
}

export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const hashToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

export function parseCookies(h = "") {
  const out = {};
  for (const part of h.split(";")) { const i = part.indexOf("="); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}
export function serializeCookie(name, value, { maxAge, secure } = {}) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge ?? 0}${secure ? "; Secure" : ""}`;
}

/** Sliding-window failure counter (in memory). */
export class Throttle {
  constructor(max, windowMs) { this.max = max; this.windowMs = windowMs; this.m = new Map(); }
  #live(k) { const e = this.m.get(k); if (e && Date.now() - e.t > this.windowMs) this.m.delete(k); return this.m.get(k); }
  blocked(k) { return (this.#live(k)?.n || 0) >= this.max; }
  hit(k) { const e = this.#live(k); if (e) e.n++; else this.m.set(k, { n: 1, t: Date.now() }); }
  reset(k) { this.m.delete(k); }
}
