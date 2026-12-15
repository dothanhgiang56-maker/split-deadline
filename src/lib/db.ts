import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { Pool, types, type PoolClient } from "pg";
import { SCHEMA_SQL } from "@/lib/db-schema";
import { toPostgresSQL } from "@/lib/db-sql";

type Parameter = string | number | null | Buffer | Uint8Array;
interface Statement {
  get(...params: Parameter[]): Promise<unknown>;
  all(...params: Parameter[]): Promise<Array<Record<string, unknown>>>;
  run(...params: Parameter[]): Promise<{ changes: number }>;
}
export interface Database {
  driver: "sqlite" | "postgres";
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

const state = globalThis as unknown as {
  __studyPlannerDatabase?: Database;
  __studyPlannerPool?: Pool;
  __studyPlannerSQLite?: DatabaseSync;
  __studyPlannerTransactionContext?: AsyncLocalStorage<PoolClient | "sqlite">;
  __studyPlannerSQLiteQueue?: Promise<unknown>;
};
const transactionContext = state.__studyPlannerTransactionContext ||= new AsyncLocalStorage<PoolClient | "sqlite">();

async function exclusive<T>(operation: () => T | Promise<T>): Promise<T> {
  const current = (state.__studyPlannerSQLiteQueue || Promise.resolve()).then(operation, operation);
  state.__studyPlannerSQLiteQueue = current.catch(() => {});
  return current;
}

function localOperation<T>(operation: () => T | Promise<T>): Promise<T> {
  return transactionContext.getStore() === "sqlite"
    ? Promise.resolve().then(operation)
    : exclusive(operation);
}

export function getDb(): Database {
  if (state.__studyPlannerDatabase) return state.__studyPlannerDatabase;
  const driver = process.env.DATABASE_DRIVER || (process.env.DATABASE_URL ? "postgres" : "sqlite");
  if (driver !== "postgres" && driver !== "sqlite") throw new Error("DATABASE_DRIVER phải là sqlite hoặc postgres.");

  if (driver === "postgres") {
    if (!process.env.DATABASE_URL) throw new Error("Thiếu DATABASE_URL cho PostgreSQL.");
    const pool = state.__studyPlannerPool ||= new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000,
      enableChannelBinding: true,
      types: { getTypeParser(oid, format) { return oid === 20 ? Number : types.getTypeParser(oid, format); } },
    });
    pool.on("error", () => console.error("PostgreSQL: kết nối nền bị gián đoạn."));
    async function query(sql: string, params: Parameter[] = []) {
      const client = transactionContext.getStore();
      return (client && client !== "sqlite" ? client : pool).query(toPostgresSQL(sql), params);
    }
    state.__studyPlannerDatabase = {
      driver,
      prepare(sql) {
        return {
          async get(...params) { return (await query(sql, params)).rows[0]; },
          async all(...params) { return (await query(sql, params)).rows; },
          async run(...params) { return { changes: (await query(sql, params)).rowCount || 0 }; },
        };
      },
      async exec(sql) { await query(sql); },
      async close() { await pool.end(); delete state.__studyPlannerDatabase; delete state.__studyPlannerPool; },
    };
  } else {
    const filename = path.resolve(process.cwd(), process.env.DATABASE_PATH || "./data/study-planner.db");
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    const connection = state.__studyPlannerSQLite = new DatabaseSync(filename);
    connection.exec(SCHEMA_SQL);
    const columns = new Set((connection.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>).map((row) => row.name));
    for (const [name, definition] of Object.entries({
      role: "TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'))",
      is_banned: "INTEGER NOT NULL DEFAULT 0 CHECK (is_banned IN (0, 1))",
      banned_at: "TEXT", ban_reason: "TEXT",
    })) if (!columns.has(name)) connection.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
    const docColumns = connection.prepare("PRAGMA table_info(documents)").all() as Array<{ name: string }>;
    if (!docColumns.some((column) => column.name === "file_data")) connection.exec("ALTER TABLE documents ADD COLUMN file_data BLOB");
    state.__studyPlannerDatabase = {
      driver,
      prepare(sql) {
        return {
          async get(...params) { return localOperation(() => connection.prepare(sql).get(...params as SQLInputValue[])); },
          async all(...params) { return localOperation(() => connection.prepare(sql).all(...params as SQLInputValue[])); },
          async run(...params) { return localOperation(() => ({ changes: Number(connection.prepare(sql).run(...params as SQLInputValue[]).changes) })); },
        };
      },
      async exec(sql) { await localOperation(() => connection.exec(sql)); },
      async close() { await localOperation(() => connection.close()); delete state.__studyPlannerDatabase; delete state.__studyPlannerSQLite; },
    };
  }
  return state.__studyPlannerDatabase;
}

export async function withTransaction<T>(operation: () => T | Promise<T>): Promise<T> {
  if (transactionContext.getStore()) return operation();
  const db = getDb();
  if (db.driver === "sqlite") return exclusive(async () => {
    state.__studyPlannerSQLite!.exec("BEGIN IMMEDIATE");
    try {
      const result = await transactionContext.run("sqlite", operation);
      state.__studyPlannerSQLite!.exec("COMMIT");
      return result;
    } catch (error) { state.__studyPlannerSQLite!.exec("ROLLBACK"); throw error; }
  });
  const client = await state.__studyPlannerPool!.connect();
  try {
    await client.query("BEGIN");
    const result = await transactionContext.run(client, operation);
    await client.query("COMMIT");
    return result;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
