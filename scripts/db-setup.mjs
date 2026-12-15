import { loadEnvironment, safeFailure } from "./environment.mjs";
loadEnvironment();
if (!process.env.DIRECT_URL && !process.env.DATABASE_URL) {
  console.error("Thiếu DIRECT_URL hoặc DATABASE_URL. Đặt connection string trong môi trường server.");
  process.exitCode = 1;
} else {
  process.env.DATABASE_URL = process.env.DIRECT_URL || process.env.DATABASE_URL;
  process.env.DATABASE_DRIVER = "postgres";
  const { getDb, withTransaction } = await import("@/lib/db");
  const { SCHEMA_SQL } = await import("@/lib/db-schema");
  const db = getDb();
  try {
    await withTransaction(async () => {
      await db.exec("SELECT pg_advisory_xact_lock(1847251901)");
      await db.exec(SCHEMA_SQL);
      await db.exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin'));
        ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned INTEGER NOT NULL DEFAULT 0 CHECK (is_banned IN (0, 1));
        ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_at TEXT;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason TEXT;
        ALTER TABLE documents ADD COLUMN IF NOT EXISTS file_data BYTEA;`);
    });
    console.log("Đã khởi tạo/cập nhật schema Neon; giữ nguyên dữ liệu hiện có.");
  } catch (error) { safeFailure(error); }
  finally { await db.close(); }
}
