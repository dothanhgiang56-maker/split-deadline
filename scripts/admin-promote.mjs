import { loadEnvironment, safeFailure } from "./environment.mjs";
loadEnvironment();
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Cách dùng: npm run admin:promote -- email@example.com"); process.exitCode = 1;
} else {
  const { getDb } = await import("@/lib/db");
  const db = getDb();
  try {
    const result = await db.prepare("UPDATE users SET role = 'admin', is_banned = 0, banned_at = NULL, ban_reason = NULL, updated_at = datetime('now') WHERE LOWER(email) = ?").run(email);
    if (!result.changes) throw new Error("Không tìm thấy tài khoản đã đăng ký. Không tạo tài khoản hoặc mật khẩu mới.");
    console.log(`Đã cấp quyền admin cho ${email}.`);
  } catch (error) { safeFailure(error); }
  finally { await db.close(); }
}
