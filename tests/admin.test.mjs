import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const directory = mkdtempSync(join(tmpdir(), "split-admin-"));
process.env.DATABASE_DRIVER = "sqlite";
process.env.DATABASE_PATH = join(directory, "test.db");
const { getDb, withTransaction } = await import("@/lib/db");
const { setUserBan, AdminActionError } = await import("@/lib/admin");
const { readSessionUser } = await import("@/lib/session-store");
const db = getDb();
beforeEach(async () => {
  await db.exec("DELETE FROM admin_actions; DELETE FROM users;");
  for (const [id, role] of [["admin", "admin"], ["member", "user"], ["other-admin", "admin"]]) {
    await db.prepare("INSERT INTO users (id, email, name, password_hash, role) VALUES (?, ?, ?, ?, ?)")
      .run(id, `${id}@example.invalid`, id, "test-hash", role);
  }
  await db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)").run("member-session", "member", "2030-01-01");
});
after(async () => { await db.close(); rmSync(directory, { recursive: true, force: true }); });

test("members cannot ban users or bypass the role check", async () => {
  await assert.rejects(setUserBan("member", "other-admin", true), (error) => error instanceof AdminActionError && error.status === 403);
  assert.equal((await db.prepare("SELECT is_banned FROM users WHERE id = 'member'").get()).is_banned, 0);
});
test("admins cannot ban themselves or another admin", async () => {
  await assert.rejects(setUserBan("admin", "admin", true), AdminActionError);
  await assert.rejects(setUserBan("admin", "other-admin", true), AdminActionError);
});
test("banning revokes sessions and writes an audit record without deleting the user", async () => {
  await setUserBan("admin", "member", true, "Test ban");
  const member = await db.prepare("SELECT * FROM users WHERE id = 'member'").get();
  assert.equal(member.is_banned, 1);
  assert.equal(member.ban_reason, "Test ban");
  assert.equal(member.password_hash, "test-hash");
  assert.equal((await db.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = 'member'").get()).total, 0);
  assert.equal((await db.prepare("SELECT action FROM admin_actions WHERE target_user_id = 'member'").get()).action, "ban");
});
test("unbanning restores access without restoring expired sessions", async () => {
  await setUserBan("admin", "member", true, "Test ban");
  await setUserBan("admin", "member", false);
  const member = await db.prepare("SELECT is_banned, banned_at, ban_reason FROM users WHERE id = 'member'").get();
  assert.deepEqual({ ...member }, { is_banned: 0, banned_at: null, ban_reason: null });
  assert.equal((await db.prepare("SELECT COUNT(*) AS total FROM sessions WHERE user_id = 'member'").get()).total, 0);
});
test("banned users are rejected even if an old session remains in the database", async () => {
  assert.equal((await readSessionUser("member-session")).role, "user");
  await db.prepare("UPDATE users SET is_banned = 1 WHERE id = 'member'").run();
  assert.equal(await readSessionUser("member-session"), null);
  assert.equal((await db.prepare("SELECT COUNT(*) AS total FROM sessions WHERE token = 'member-session'").get()).total, 0);
});
test("expired and malformed session expiration dates cannot authenticate", async () => {
  for (const expiration of ["2000-01-01", "invalid-date"]) {
    await db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, 'member', ?)").run(expiration, expiration);
    assert.equal(await readSessionUser(expiration), null);
  }
});
test("a banned admin cannot perform actions even with a previously valid ID", async () => {
  await db.prepare("UPDATE users SET is_banned = 1 WHERE id = 'admin'").run();
  await assert.rejects(setUserBan("admin", "member", true), (error) => error.status === 403);
});
test("concurrent SQLite transactions remain isolated and roll back independently", async () => {
  const first = withTransaction(async () => {
    await db.prepare("UPDATE users SET name = 'rollback-name' WHERE id = 'member'").run();
    await new Promise((resolve) => setTimeout(resolve, 15));
    throw new Error("rollback");
  });
  const second = withTransaction(async () => {
    assert.equal((await db.prepare("SELECT name FROM users WHERE id = 'member'").get()).name, "member");
    await db.prepare("UPDATE users SET name = 'committed' WHERE id = 'member'").run();
  });
  const results = await Promise.allSettled([first, second]);
  assert.equal(results[0].status, "rejected");
  assert.equal(results[1].status, "fulfilled");
  assert.equal((await db.prepare("SELECT name FROM users WHERE id = 'member'").get()).name, "committed");
});
