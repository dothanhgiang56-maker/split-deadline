import { loadEnvironment, safeFailure } from "./environment.mjs";
loadEnvironment();
process.env.DATABASE_DRIVER = "postgres";
const { getDb } = await import("@/lib/db");
const db = getDb();
try {
  const row = await db.prepare("SELECT current_database() AS database_name, NOW()::text AS server_time").get();
  console.log("Kết nối PostgreSQL thành công:", row.database_name);
  const tables = await db.prepare("SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('users', 'sessions', 'study_projects', 'documents', 'study_plans', 'admin_actions')").get();
  console.log("Số bảng chính đã sẵn sàng:", tables.total, "/ 6");
} catch (error) { safeFailure(error); }
finally { await db.close(); }
