import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { loadEnvironment, safeFailure } from "./environment.mjs";
loadEnvironment();
const filename = path.resolve(process.argv[2] || process.env.DATABASE_PATH || "./data/study-planner.db");
if (!existsSync(filename)) {
  console.error("Không tìm thấy SQLite local để chuyển dữ liệu."); process.exitCode = 1;
} else {
  process.env.DATABASE_URL = process.env.DIRECT_URL || process.env.DATABASE_URL;
  process.env.DATABASE_DRIVER = "postgres";
  const { getDb, withTransaction } = await import("@/lib/db");
  const db = getDb();
  const local = new DatabaseSync(filename, { readOnly: true });
  try {
    // Skip local sessions: the deployed website issues its own secure cookies.
    const tables = ["users", "user_settings", "study_projects", "documents", "document_chunks", "study_plans", "study_days", "lessons", "quizzes", "quiz_questions", "quiz_attempts", "learning_progress", "admin_actions"];
    const existing = await db.prepare("SELECT COUNT(*) AS total FROM users").get();
    if (Number(existing.total) > 0) throw new Error("Neon đã có tài khoản. Dừng để tránh ghi đè dữ liệu; dùng database/branch trống cho lần import đầu tiên.");
    const available = new Set(local.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name));
    let imported = 0;
    await withTransaction(async () => {
      await db.exec("LOCK TABLE users IN EXCLUSIVE MODE");
      const check = await db.prepare("SELECT COUNT(*) AS total FROM users").get();
      if (Number(check.total)) throw new Error("Neon vừa có dữ liệu mới; hủy import để giữ nguyên dữ liệu.");
      for (const table of tables) {
        if (!available.has(table)) continue;
        for (const sourceRow of local.prepare(`SELECT * FROM ${table}`).all()) {
          const row = { ...sourceRow };
          if (table === "documents") {
            if (!row.file_data && row.storage_path && existsSync(row.storage_path)) row.file_data = readFileSync(row.storage_path);
            if (row.status === "parsed" && !row.file_data) throw new Error("Thiếu tệp gốc của một tài liệu; hủy import để tránh chuyển dữ liệu không đầy đủ.");
            row.storage_path = "";
          }
          const columns = Object.keys(row);
          await db.prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
            .run(...columns.map((column) => row[column]));
          imported++;
        }
      }
    });
    console.log(`Đã chuyển ${imported} bản ghi vào Neon, giữ nguyên ID, mật khẩu băm, quyền admin và tài liệu. SQLite local vẫn được giữ nguyên.`);
  } catch (error) { safeFailure(error); }
  finally { local.close(); await db.close(); }
}
