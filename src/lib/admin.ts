import { getDb, withTransaction } from "@/lib/db";
import { generateId } from "@/lib/crypto";

export class AdminActionError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function setUserBan(adminId: string, targetId: string, banned: boolean, reason = "") {
  const db = getDb();
  return withTransaction(async () => {
    const lock = db.driver === "postgres" ? " FOR UPDATE" : "";
    const actor = await db.prepare("SELECT role, is_banned FROM users WHERE id = ?" + lock)
      .get(adminId) as { role: string; is_banned: number } | undefined;
    if (!actor || actor.role !== "admin" || actor.is_banned) throw new AdminActionError("Bạn không có quyền quản trị.", 403);
    if (adminId === targetId) throw new AdminActionError("Bạn không thể tự khóa tài khoản của mình.", 400);
    const target = await db.prepare("SELECT role, is_banned FROM users WHERE id = ?" + lock)
      .get(targetId) as { role: string; is_banned: number } | undefined;
    if (!target) throw new AdminActionError("Không tìm thấy tài khoản.", 404);
    if (target.role === "admin") throw new AdminActionError("Không thể khóa tài khoản quản trị viên.", 400);
    await db.prepare("UPDATE users SET is_banned = ?, banned_at = ?, ban_reason = ?, updated_at = datetime('now') WHERE id = ?")
      .run(banned ? 1 : 0, banned ? new Date().toISOString() : null, banned ? reason : null, targetId);
    if (banned) await db.prepare("DELETE FROM sessions WHERE user_id = ?").run(targetId);
    await db.prepare("INSERT INTO admin_actions (id, admin_id, target_user_id, action, reason) VALUES (?, ?, ?, ?, ?)")
      .run(generateId(), adminId, targetId, banned ? "ban" : "unban", reason);
  });
}
