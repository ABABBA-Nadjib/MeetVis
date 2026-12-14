import test from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, validateSignup, passwordProblem, hashToken, newToken, parseCookies, serializeCookie, Throttle, normalizeEmail } from "../src/authlib.js";
import { createStore } from "../src/store.js";

test("password hash is salted, never plain text, and verifies", async () => {
  const a = await hashPassword("Correct-horse-1"), b = await hashPassword("Correct-horse-1");
  assert.notEqual(a, b); assert.ok(a.startsWith("scrypt$")); assert.ok(!a.includes("Correct-horse-1"));
  assert.equal(await verifyPassword("Correct-horse-1", a), true);
  assert.equal(await verifyPassword("Correct-horse-2", a), false);
});
test("verifyPassword rejects malformed stored values", async () => {
  assert.equal(await verifyPassword("x", "garbage"), false);
  assert.equal(await verifyPassword("x", "bcrypt$1$2$3$4$5"), false);
});
test("password rules", () => {
  assert.match(passwordProblem("short1"), /10 characters/);
  assert.match(passwordProblem("onlylettersonly"), /letter and one number/);
  assert.match(passwordProblem("1234567890"), /letter and one number/);
  assert.match(passwordProblem("password123"), /predictable/);
  assert.equal(passwordProblem("Sunny-day-2026"), null);
  assert.match(passwordProblem("a1".repeat(70)), /at most 128/);
});
test("signup validation normalises and rejects bad input", () => {
  const ok = validateSignup({ name: "  Sara   Ahmed ", email: " Sara@Example.COM ", password: "Sunny-day-2026" });
  assert.equal(ok.name, "Sara Ahmed"); assert.equal(ok.email, "sara@example.com");
  assert.match(validateSignup({ name: "", email: "a@b.co", password: "Sunny-day-2026" }).error, /name/);
  assert.match(validateSignup({ name: "A", email: "nope", password: "Sunny-day-2026" }).error, /email/);
  assert.match(validateSignup({ name: "A<script>", email: "a@b.co", password: "x" }).error, /Password/);
  assert.equal(validateSignup({ name: "<>", email: "a@b.co", password: "Sunny-day-2026" }).error?.includes("name"), true);
});
test("tokens are random and stored hashed", () => {
  const t = newToken(); assert.ok(t.length >= 43); assert.notEqual(t, newToken());
  assert.equal(hashToken(t).length, 64); assert.notEqual(hashToken(t), t);
});
test("cookies parse and serialise with security flags", () => {
  assert.deepEqual(parseCookies("a=1; mv_session=abc%20d"), { a: "1", mv_session: "abc d" });
  const c = serializeCookie("mv_session", "tok", { maxAge: 60, secure: true });
  assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Lax/); assert.match(c, /Secure/); assert.match(c, /Max-Age=60/);
});
test("throttle blocks after max failures and resets", () => {
  const t = new Throttle(3, 60000); for (let i = 0; i < 3; i++) { assert.equal(t.blocked("k"), false); t.hit("k"); }
  assert.equal(t.blocked("k"), true); t.reset("k"); assert.equal(t.blocked("k"), false);
});
test("store: users, duplicate email, sessions", async () => {
  const s = await createStore("");
  const u = await s.createUser({ id: "u1", name: "A", email: normalizeEmail("A@x.io"), passwordHash: "h" });
  await assert.rejects(() => s.createUser({ id: "u2", name: "B", email: "a@x.io", passwordHash: "h" }), (e) => e.code === "EMAIL_TAKEN");
  assert.equal((await s.getUserByEmail("a@x.io")).id, "u1");
  await s.createSession("h1", u.id, new Date(Date.now() + 1000));
  assert.equal((await s.getSession("h1")).email, "a@x.io");
  await s.createSession("h2", u.id, new Date(Date.now() - 1000));
  assert.equal(await s.getSession("h2"), null);
  await s.deleteUserSessions(u.id); assert.equal(await s.getSession("h1"), null);
});
test("store: reset token is single-use and expires", async () => {
  const s = await createStore("");
  await s.createResetToken("r1", "u1", new Date(Date.now() + 60000));
  assert.equal(await s.consumeResetToken("r1"), "u1"); assert.equal(await s.consumeResetToken("r1"), null);
  await s.createResetToken("r2", "u1", new Date(Date.now() - 1)); assert.equal(await s.consumeResetToken("r2"), null);
  assert.equal(await s.consumeResetToken("unknown"), null);
});
test("store: meetings are scoped to their owner", async () => {
  const s = await createStore("");
  await s.createMeeting("m1", Buffer.from("h"), "u1", "Standup"); await s.createMeeting("m2", Buffer.from("h"), "u2", "Other"); await s.createMeeting("g1", Buffer.from("h"));
  assert.deepEqual((await s.listMeetings("u1")).map((m) => m.id), ["m1"]);
  assert.equal(await s.renameMeeting("m2", "u1", "hack"), false); assert.equal(await s.renameMeeting("m1", "u1", "Weekly"), true);
  assert.equal((await s.getMeeting("m1")).title, "Weekly"); assert.equal((await s.getMeeting("m1")).ownerId, "u1");
  assert.equal(await s.deleteMeeting("m2", "u1"), false); assert.ok(await s.getMeeting("m2"));
  assert.equal(await s.deleteMeeting("m1", "u1"), true); assert.equal(await s.getMeeting("m1"), null);
  assert.equal((await s.getMeeting("g1")).ownerId, null); // guest meeting still works
});
