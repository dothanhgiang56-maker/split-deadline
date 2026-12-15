import assert from "node:assert/strict";
import { after, test } from "node:test";

process.env.DATABASE_DRIVER = "postgres";
process.env.DATABASE_URL = "postgresql://test:test@database.example.invalid/test?sslmode=require";
const commands = [];
let nextId = 0;
const pool = {
  on() {},
  async query(sql, values) { commands.push({ id: "pool", sql, values }); return { rows: [{ id: "row" }], rowCount: 2 }; },
  async connect() {
    const id = ++nextId;
    return {
      async query(sql, values) { commands.push({ id, sql, values }); return { rows: [{ id: "row" }], rowCount: 1 }; },
      release() { commands.push({ id, sql: "RELEASE" }); },
    };
  },
  async end() {},
};
globalThis.__studyPlannerPool = pool;
const { getDb, withTransaction } = await import("@/lib/db");
const { toPostgresSQL } = await import("@/lib/db-sql");
const db = getDb();
after(async () => { await db.close(); });

test("PostgreSQL binds preserve question marks in quoted strings and comments", () => {
  assert.equal(toPostgresSQL("SELECT '?' AS literal, ? AS value -- ?\n WHERE id = ?"), "SELECT '?' AS literal, $1 AS value -- ?\n WHERE id = $2");
});
test("SQLite-specific schema constructs become PostgreSQL-compatible SQL", () => {
  const sql = toPostgresSQL("PRAGMA foreign_keys = ON;\nCREATE TABLE t (data BLOB, created TEXT DEFAULT (datetime('now')))");
  assert.ok(!sql.includes("PRAGMA"));
  assert.ok(sql.includes("BYTEA"));
  assert.ok(sql.includes("CURRENT_TIMESTAMP"));
});
test("the PostgreSQL adapter returns rows and affected-row counts", async () => {
  assert.equal(db.driver, "postgres");
  assert.deepEqual(await db.prepare("SELECT ? AS id").get("test-value"), { id: "row" });
  assert.equal(commands.at(-1).sql, "SELECT $1 AS id");
  assert.deepEqual(commands.at(-1).values, ["test-value"]);
  assert.deepEqual(await db.prepare("DELETE FROM sessions WHERE token = ?").run("token"), { changes: 2 });
});
test("each transaction uses its own checked-out PostgreSQL connection", async () => {
  commands.length = 0;
  await Promise.all(["first", "second"].map((value) => withTransaction(async () => {
    await db.prepare("INSERT INTO items (id) VALUES (?)").run(value);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await db.prepare("UPDATE items SET name = ? WHERE id = ?").run(value, value);
  })));
  assert.ok(commands.every((command) => command.id !== "pool"));
  for (const id of new Set(commands.map((command) => command.id))) {
    assert.deepEqual(commands.filter((command) => command.id === id).map((command) => command.sql.split(" ")[0]), ["BEGIN", "INSERT", "UPDATE", "COMMIT", "RELEASE"]);
  }
});
test("failed PostgreSQL transactions roll back and release their connection", async () => {
  commands.length = 0;
  await assert.rejects(withTransaction(async () => { await db.prepare("UPDATE users SET name = ?").run("test"); throw new Error("fail"); }));
  assert.deepEqual(commands.map((command) => command.sql.split(" ")[0]), ["BEGIN", "UPDATE", "ROLLBACK", "RELEASE"]);
});
